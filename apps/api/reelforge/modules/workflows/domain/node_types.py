from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from reelforge.modules.workflows.domain.params import (
    AgentParams,
    AssembleParams,
    DepthParams,
    FrameCriticParams,
    KeyframesParams,
    MotionParams,
    Params,
    ProviderParams,
    ReviewParams,
    ScriptParams,
    SubtitlesParams,
    TopicParams,
    VoiceParams,
)

PortType = Literal[
    "Topic", "Script", "Notes", "Verdicts", "Images", "Depth", "Audio", "Words", "Clips", "Video"
]
SCENE_PORTS: frozenset[PortType] = frozenset({"Images", "Depth", "Audio", "Words", "Clips"})


@dataclass(frozen=True)
class NodeType:
    title: str
    description: str
    inputs: dict[str, PortType]
    outputs: dict[str, PortType]
    params: type[Params]
    model: Callable[[Any], str | None]
    suffix: str | None = None
    files: tuple[str, ...] = field(default=())
    loop_inputs: dict[str, PortType] = field(default_factory=dict)

    def outputs_for(self, scenes: int) -> list[str]:
        if self.suffix is None:
            return list(self.files)
        return [f"scene-{number:02d}{self.suffix}" for number in range(1, scenes + 1)]


def no_model(_params: object) -> None:
    return None


def chosen_provider(params: ProviderParams) -> str | None:
    return params.provider


def motion_model(params: MotionParams) -> str | None:
    return "ltx-video" if params.video else None


NODE_TYPES: dict[str, NodeType] = {
    "topic": NodeType(
        "Topic",
        "The run's input: what the video explains. Writes topic.txt.",
        {},
        {"topic": "Topic"},
        TopicParams,
        no_model,
        files=("topic.txt",),
    ),
    "script": NodeType(
        "Script",
        "Writes script.json: a character, a style and 6\u20138 scenes.",
        {"topic": "Topic"},
        {"script": "Script"},
        ScriptParams,
        chosen_provider,
        files=("script.json",),
        loop_inputs={"notes": "Notes"},
    ),
    "agent": NodeType(
        "Critic",
        "An agent that scores the script from 1 to 10 and writes notes on what to change.",
        {"script": "Script"},
        {"notes": "Notes"},
        AgentParams,
        chosen_provider,
        files=("answer.json",),
    ),
    "review": NodeType(
        "Review",
        "Pauses the run until you approve the script, then passes it on.",
        {"script": "Script"},
        {"script": "Script"},
        ReviewParams,
        no_model,
        files=("script.json",),
    ),
    "keyframes": NodeType(
        "Keyframes",
        "Draws one 576\u00d71024 keyframe per scene.",
        {"script": "Script"},
        {"images": "Images"},
        KeyframesParams,
        chosen_provider,
        suffix=".png",
        loop_inputs={"notes": "Verdicts"},
    ),
    "frame-critic": NodeType(
        "Frame critic",
        "An agent that looks at every keyframe and finds the ones with broken anatomy, "
        "a missed prompt or another character.",
        {"script": "Script", "images": "Images"},
        {"notes": "Verdicts"},
        FrameCriticParams,
        chosen_provider,
        files=("answer.json",),
    ),
    "depth": NodeType(
        "Depth",
        "Estimates a depth map for every keyframe.",
        {"script": "Script", "images": "Images"},
        {"depth": "Depth"},
        DepthParams,
        chosen_provider,
        suffix=".png",
    ),
    "voice": NodeType(
        "Voice",
        "Speaks each scene's narration into a WAV.",
        {"script": "Script"},
        {"audio": "Audio"},
        VoiceParams,
        chosen_provider,
        suffix=".wav",
    ),
    "subtitles": NodeType(
        "Subtitles",
        "Times every spoken word.",
        {"script": "Script", "audio": "Audio"},
        {"words": "Words"},
        SubtitlesParams,
        chosen_provider,
        suffix=".json",
    ),
    "motion": NodeType(
        "Motion",
        "Renders a 1080\u00d71920 clip per scene, as long as its voice-over.",
        {"script": "Script", "images": "Images", "depth": "Depth", "audio": "Audio"},
        {"clips": "Clips"},
        MotionParams,
        motion_model,
        suffix=".mp4",
    ),
    "assemble": NodeType(
        "Assemble",
        "Joins clips and voice-over and burns in the captions: final.mp4.",
        {"script": "Script", "clips": "Clips", "audio": "Audio", "words": "Words"},
        {"video": "Video"},
        AssembleParams,
        no_model,
        files=("final.mp4",),
    ),
}
