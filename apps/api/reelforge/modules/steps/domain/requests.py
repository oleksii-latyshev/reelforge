from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path

from reelforge.modules.providers import (
    DepthProvider,
    ImageProvider,
    LLMProvider,
    MotionProvider,
    TranscribeProvider,
    VisionProvider,
)
from reelforge.modules.steps.domain.critique import Role
from reelforge.modules.steps.domain.frames import FrameVerdict
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.domain.script import Feedback


@dataclass(frozen=True)
class ScriptRequest:
    topic: str
    folder: Path
    llm: LLMProvider
    instructions: str = ""
    feedback: Feedback | None = None


@dataclass(frozen=True)
class AgentRequest:
    script: Path
    folder: Path
    llm: LLMProvider
    role: Role
    pass_score: int
    instructions: str = ""


@dataclass(frozen=True)
class KeyframesRequest:
    script: Path
    folder: Path
    images: ImageProvider
    on_scene: OnScene = no_progress
    style: str = ""
    draw_character_first: bool = False
    seeds: Mapping[int, int] = field(default_factory=dict)
    take: int = 0


@dataclass(frozen=True)
class FrameTurn:
    scene: int
    round: int
    seed: int


@dataclass(frozen=True)
class FrameCriticRequest:
    script: Path
    keyframes: Path
    vision: VisionProvider
    turns: Sequence[FrameTurn] | None = None
    on_verdict: Callable[[FrameVerdict], None] = lambda _verdict: None


@dataclass(frozen=True)
class DepthRequest:
    script: Path
    keyframes: Path
    folder: Path
    depth: DepthProvider
    on_scene: OnScene = no_progress


@dataclass(frozen=True)
class SubtitlesRequest:
    script: Path
    voice: Path
    folder: Path
    transcriber: TranscribeProvider
    on_scene: OnScene = no_progress


@dataclass(frozen=True)
class MotionRequest:
    script: Path
    keyframes: Path
    depth: Path
    voice: Path
    folder: Path
    motion: MotionProvider
    seconds: Sequence[float] | None = None
    video: MotionProvider | None = None
    on_scene: OnScene = no_progress


@dataclass(frozen=True)
class AssembleRequest:
    script: Path
    clips: Path
    voice: Path
    subtitles: Path
    folder: Path
    ffmpeg: str = "ffmpeg"
    ffprobe: str = "ffprobe"
