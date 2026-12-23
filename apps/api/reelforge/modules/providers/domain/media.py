from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

CameraMove = Literal["push_in", "pan_left", "pan_right"]


@dataclass(frozen=True)
class ImageRequest:
    prompt: str
    seed: int
    reference: Path | None = None


@dataclass(frozen=True)
class ClipRequest:
    keyframe: Path
    depth: Path
    move: CameraMove
    seconds: float
    output: Path


@dataclass(frozen=True)
class Speech:
    pcm: bytes
    sample_rate: int


class Word(BaseModel):
    text: str = Field(min_length=1)
    start: float = Field(ge=0)
    end: float = Field(ge=0)
