"""The node registry: every node type, its typed ports, its params and the providers it may use.

A node's outputs are files in its own folder, `jobs/<job-id>/<node-id>/`; an input is the folder of
the node its edge comes from (docs/architecture/pipeline.md › Nodes). The provider is a param, local
by default; a cloud provider validates only while its key is in the environment
(docs/architecture/providers.md › Keys). Providers are created only when their node runs, so this
module imports on any platform.
"""

import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Annotated, Any, Literal, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    field_validator,
)

from reelforge.modules.steps import (
    ANSWER_FILE,
    PROMPT,
    Critique,
    Feedback,
    OnScene,
    Role,
    run_agent,
    run_assemble,
    run_depth,
    run_keyframes,
    run_motion,
    run_script,
    run_subtitles,
    run_voice,
    write_atomic,
)
from reelforge.workflow import review

PortType = Literal[
    "Topic", "Script", "Notes", "Images", "Depth", "Audio", "Words", "Clips", "Video"
]
# Ports holding one `scene-NN.*` file per scene; a scene's slice of such an input is that file.
SCENE_PORTS: frozenset[PortType] = frozenset({"Images", "Depth", "Audio", "Words", "Clips"})
MAX_TOPIC = 200
MAX_INSTRUCTIONS = 1000
# FLUX reads about 256 tokens, shared with the character and the scene.
MAX_STYLE = 200


@dataclass(frozen=True)
class Provider:
    """A model or service a node can use. `key` is the environment variable a cloud one needs."""

    title: str
    make: Callable[[], Any]
    key: str | None = None
    # A cloud provider called for real, not only tested on recorded responses
    # (docs/architecture/providers.md › Provider status).
    live: bool = False

    @property
    def local(self) -> bool:
        return self.key is None


def _ollama() -> Any:
    from reelforge.providers.local.ollama import OllamaProvider

    return OllamaProvider()


def _mflux() -> Any:
    from reelforge.providers.local.mflux import MfluxProvider

    return MfluxProvider()


def _fal_flux() -> Any:
    from reelforge.providers.cloud.fal import FalImages, FalQueue

    return FalImages(FalQueue(os.environ["FAL_KEY"]))


def _replicate_flux() -> Any:
    from reelforge.providers.cloud.replicate import ReplicateImages, ReplicateRunner

    return ReplicateImages(ReplicateRunner(os.environ["REPLICATE_API_TOKEN"]))


def _depth_anything() -> Any:
    from reelforge.providers.local.depth_anything import DepthAnythingProvider

    return DepthAnythingProvider()


def _kokoro() -> Any:
    from reelforge.providers.local.kokoro import KokoroProvider

    return KokoroProvider()


def _elevenlabs() -> Any:
    from reelforge.providers.cloud.elevenlabs import ElevenLabsProvider

    return ElevenLabsProvider()


def _whisper() -> Any:
    from reelforge.providers.local.whisper import WhisperProvider

    return WhisperProvider()


def _parallax() -> Any:
    from reelforge.providers.local.parallax import ParallaxProvider

    return ParallaxProvider()


def _fal_motion(model: Literal["kling", "veo"]) -> Callable[[], Any]:
    def make() -> Any:
        from reelforge.providers.cloud.fal import FalMotion, FalQueue

        return FalMotion(FalQueue(os.environ["FAL_KEY"]), model)

    return make


def _replicate_kling() -> Any:
    from reelforge.providers.cloud.replicate import ReplicateMotion, ReplicateRunner

    return ReplicateMotion(ReplicateRunner(os.environ["REPLICATE_API_TOKEN"]))


def _ltx_video() -> Any:
    from reelforge.providers.local.ltx_video import LtxVideoProvider

    return LtxVideoProvider()


PROVIDERS: dict[str, Provider] = {
    "ollama": Provider("Ollama, Qwen3 8B", _ollama),
    "mflux": Provider("mflux, FLUX.1 schnell", _mflux),
    "fal-flux": Provider("fal, FLUX.1 schnell", _fal_flux, "FAL_KEY"),
    "replicate-flux": Provider("Replicate, FLUX.1 schnell", _replicate_flux, "REPLICATE_API_TOKEN"),
    "depth-anything": Provider("Depth Anything V2 Small", _depth_anything),
    "kokoro": Provider("Kokoro", _kokoro),
    "elevenlabs": Provider("ElevenLabs", _elevenlabs, "ELEVENLABS_API_KEY", live=True),
    "whisper": Provider("mlx-whisper", _whisper),
    "parallax": Provider("Depth parallax, ffmpeg", _parallax),
    "fal-kling": Provider("fal, Kling O3", _fal_motion("kling"), "FAL_KEY"),
    "fal-veo": Provider("fal, Veo 3 Fast", _fal_motion("veo"), "FAL_KEY"),
    "replicate-kling": Provider("Replicate, Kling 2.6", _replicate_kling, "REPLICATE_API_TOKEN"),
    "ltx-video": Provider("LTX-Video in ComfyUI", _ltx_video),
}


def available(provider: str) -> str:
    """Accept a provider that is local or whose key is set; otherwise say how to make it usable."""
    key = PROVIDERS[provider].key
    if key is not None and not os.environ.get(key):
        raise ValueError(
            f"The {provider} provider needs {key}, which is not set. "
            "Add it to .env (see .env.example) or choose a local provider."
        )
    return provider


# Blank text is the same as no text, so it changes neither the prompt nor the cache key.
Text = Annotated[str, StringConstraints(strip_whitespace=True)]


class Params(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProviderParams(Params):
    """Params with a `provider` field; subclasses narrow it to the providers of their node type."""

    @field_validator("provider", check_fields=False)
    @classmethod
    def key_is_set(cls, value: str, info: ValidationInfo) -> str:
        # Keeping a workflow needs no key, running it does (`reelforge.workflow.share`).
        return available(value) if (info.context or {}).get("keys", True) else value


def provider_choices(params: type[BaseModel]) -> list[str]:
    """The ids of the providers a node type can use; none for one without a model."""
    field = params.model_fields.get("provider")
    return list(get_args(field.annotation)) if field is not None else []


class TopicParams(Params):
    text: str = Field("", max_length=MAX_TOPIC, description="What the video explains.")


class ReviewParams(Params):
    pass


class ScriptParams(ProviderParams):
    provider: Literal["ollama"] = "ollama"
    instructions: Text = Field(
        "",
        max_length=MAX_INSTRUCTIONS,
        description="Your instructions, added to Reelforge's own rules for the script.",
    )


class AgentParams(ProviderParams):
    role: Role = Field("critic", description="What the agent does with the script.")
    provider: Literal["ollama"] = "ollama"
    instructions: Text = Field(
        "",
        max_length=MAX_INSTRUCTIONS,
        description="Your instructions, added to Reelforge's own rules for the critic.",
    )
    pass_score: int = Field(
        8, ge=1, le=10, description="The lowest score, of 10, at which the script passes."
    )


class KeyframesParams(ProviderParams):
    provider: Literal["mflux", "fal-flux", "replicate-flux"] = "mflux"
    style: Text = Field(
        "",
        max_length=MAX_STYLE,
        description="The style of every keyframe; empty uses the one the script chose.",
        json_schema_extra={"prompt": PROMPT},
    )


class DepthParams(ProviderParams):
    provider: Literal["depth-anything"] = "depth-anything"


class VoiceParams(ProviderParams):
    provider: Literal["kokoro", "elevenlabs"] = "kokoro"


class SubtitlesParams(ProviderParams):
    provider: Literal["whisper"] = "whisper"


class MotionParams(ProviderParams):
    provider: Literal["parallax", "fal-kling", "fal-veo", "replicate-kling"] = "parallax"
    video: bool = Field(
        False,
        description="Render scenes marked `motion: video` with LTX-Video in ComfyUI "
        "(experimental, slow); without it such a scene fails the node.",
    )


class AssembleParams(Params):
    pass


@dataclass(frozen=True)
class NodeContext:
    """What a node gets when it runs: its folder, its input folders by port, its params."""

    folder: Path
    inputs: Mapping[str, Path]
    params: Any
    providers: Mapping[str, Callable[[], Any]]
    # A per-scene node calls it after each scene it writes.
    on_scene: OnScene
    # In a loop, from the second round: the critic's verdict on the script of the round before.
    feedback: Feedback | None = None


@dataclass(frozen=True)
class NodeType:
    title: str
    description: str
    inputs: dict[str, PortType]
    outputs: dict[str, PortType]
    params: type[Params]
    # The heavy model the node loads, by provider id; None for a node that loads none.
    model: Callable[[Any], str | None]
    run: Callable[[NodeContext, Any], object]
    # A per-scene node writes `scene-NN<suffix>`; any other node writes `files`.
    suffix: str | None = None
    files: tuple[str, ...] = field(default=())
    # The shape of an agent's answer, served with the type so the editor can show it.
    answer: type[BaseModel] | None = None
    # Inputs that only an edge with `max_rounds` feeds, closing a loop; they may stay unconnected.
    loop_inputs: dict[str, PortType] = field(default_factory=dict)

    def outputs_for(self, scenes: int) -> list[str]:
        if self.suffix is None:
            return list(self.files)
        return [f"scene-{number:02d}{self.suffix}" for number in range(1, scenes + 1)]


def _write_topic(context: NodeContext, model: object) -> object:
    return write_atomic(context.folder / "topic.txt", context.params.text)


def _script(context: NodeContext, llm: Any) -> object:
    topic = (context.inputs["topic"] / "topic.txt").read_text(encoding="utf-8")
    return run_script(topic, context.folder, llm, context.params.instructions, context.feedback)


def _agent(context: NodeContext, llm: Any) -> object:
    params: AgentParams = context.params
    return run_agent(
        context.inputs["script"],
        context.folder,
        llm,
        params.role,
        params.pass_score,
        params.instructions,
    )


def _review(context: NodeContext, model: object) -> object:
    return review.run(context.inputs["script"], context.folder)


def _motion(context: NodeContext, video: Any) -> object:
    params: MotionParams = context.params
    return run_motion(
        script=context.inputs["script"],
        keyframes=context.inputs["images"],
        depth=context.inputs["depth"],
        voice=context.inputs["audio"],
        folder=context.folder,
        motion=context.providers[params.provider](),
        video=video if params.video else None,
        on_scene=context.on_scene,
    )


def _provider(params: Any) -> str | None:
    return str(params.provider)


NODE_TYPES: dict[str, NodeType] = {
    "topic": NodeType(
        "Topic",
        "The run's input: what the video explains. Writes topic.txt.",
        {},
        {"topic": "Topic"},
        TopicParams,
        lambda params: None,
        _write_topic,
        files=("topic.txt",),
    ),
    "script": NodeType(
        "Script",
        "Writes script.json: a character, a style and 6–8 scenes.",
        {"topic": "Topic"},
        {"script": "Script"},
        ScriptParams,
        _provider,
        _script,
        files=("script.json",),
        loop_inputs={"notes": "Notes"},
    ),
    "agent": NodeType(
        "Critic",
        "An agent that scores the script from 1 to 10 and writes notes on what to change.",
        {"script": "Script"},
        {"notes": "Notes"},
        AgentParams,
        _provider,
        _agent,
        files=(ANSWER_FILE,),
        answer=Critique,
    ),
    "review": NodeType(
        "Review",
        "Pauses the run until you approve the script, then passes it on.",
        {"script": "Script"},
        {"script": "Script"},
        ReviewParams,
        lambda params: None,
        _review,
        files=("script.json",),
    ),
    "keyframes": NodeType(
        "Keyframes",
        "Draws one 576×1024 keyframe per scene.",
        {"script": "Script"},
        {"images": "Images"},
        KeyframesParams,
        _provider,
        lambda c, images: run_keyframes(
            c.inputs["script"], c.folder, images, c.on_scene, c.params.style
        ),
        suffix=".png",
    ),
    "depth": NodeType(
        "Depth",
        "Estimates a depth map for every keyframe.",
        {"script": "Script", "images": "Images"},
        {"depth": "Depth"},
        DepthParams,
        _provider,
        lambda c, model: run_depth(
            c.inputs["script"], c.inputs["images"], c.folder, model, c.on_scene
        ),
        suffix=".png",
    ),
    "voice": NodeType(
        "Voice",
        "Speaks each scene's narration into a WAV.",
        {"script": "Script"},
        {"audio": "Audio"},
        VoiceParams,
        _provider,
        lambda c, model: run_voice(c.inputs["script"], c.folder, model, c.on_scene),
        suffix=".wav",
    ),
    "subtitles": NodeType(
        "Subtitles",
        "Times every spoken word.",
        {"script": "Script", "audio": "Audio"},
        {"words": "Words"},
        SubtitlesParams,
        _provider,
        lambda c, model: run_subtitles(
            c.inputs["script"], c.inputs["audio"], c.folder, model, c.on_scene
        ),
        suffix=".json",
    ),
    "motion": NodeType(
        "Motion",
        "Renders a 1080×1920 clip per scene, as long as its voice-over.",
        {"script": "Script", "images": "Images", "depth": "Depth", "audio": "Audio"},
        {"clips": "Clips"},
        MotionParams,
        lambda params: "ltx-video" if params.video else None,
        _motion,
        suffix=".mp4",
    ),
    "assemble": NodeType(
        "Assemble",
        "Joins clips and voice-over and burns in the captions: final.mp4.",
        {"script": "Script", "clips": "Clips", "audio": "Audio", "words": "Words"},
        {"video": "Video"},
        AssembleParams,
        lambda params: None,
        lambda c, model: run_assemble(
            c.inputs["script"], c.inputs["clips"], c.inputs["audio"], c.inputs["words"], c.folder
        ),
        files=("final.mp4",),
    ),
}
