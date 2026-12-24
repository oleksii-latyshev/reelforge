from typing import Annotated, Literal, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    field_validator,
)

from reelforge.modules.workflows.domain.providers import available

MAX_TOPIC = 200
MAX_INSTRUCTIONS = 1000
MAX_STYLE = 200

Role = Literal["critic"]
Text = Annotated[str, StringConstraints(strip_whitespace=True)]


class Params(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ProviderParams(Params):
    provider: str

    @field_validator("provider", check_fields=False)
    @classmethod
    def key_is_set(cls, value: str, info: ValidationInfo) -> str:
        return available(value) if (info.context or {}).get("keys", True) else value


def provider_choices(params: type[BaseModel]) -> list[str]:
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
    provider: Literal["flux2-klein", "mflux", "fal-flux", "replicate-flux"] = "flux2-klein"
    style: Text = Field(
        "",
        max_length=MAX_STYLE,
        description="The style of every keyframe; empty uses the one the script chose.",
    )


class FrameCriticParams(ProviderParams):
    provider: Literal["qwen3-vl"] = "qwen3-vl"


class DepthParams(ProviderParams):
    provider: Literal["depth-anything"] = "depth-anything"


class VoiceParams(ProviderParams):
    provider: Literal["kokoro", "elevenlabs"] = "kokoro"


class SubtitlesParams(ProviderParams):
    provider: Literal["whisper"] = "whisper"


class MotionParams(ProviderParams):
    provider: Literal["parallax", "fal-kling", "fal-veo", "replicate-kling"] = "parallax"
    video: bool = Field(
        default=False,
        description="Render scenes marked `motion: video` with LTX-Video in ComfyUI "
        "(experimental, slow); without it such a scene fails the node.",
    )


class AssembleParams(Params):
    pass
