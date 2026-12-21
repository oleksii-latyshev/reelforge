from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from reelforge.modules.steps.domain.critique import Role
from reelforge.modules.steps.domain.progress import OnScene, no_progress
from reelforge.modules.steps.domain.script import Feedback
from reelforge.providers.depth import DepthProvider
from reelforge.providers.image import ImageProvider
from reelforge.providers.llm import LLMProvider
from reelforge.providers.motion import MotionProvider
from reelforge.providers.transcribe import TranscribeProvider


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
