from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Protocol

GB = 1024**3
PEAK_LIMIT = 11 * GB


class Model(Protocol):
    def unload(self) -> None: ...


class NoModel:
    def unload(self) -> None:
        pass


@dataclass(frozen=True)
class Step[M: Model]:
    name: str
    model: Callable[[], M]
    run: Callable[[Path, M], object]
    model_key: str | None = None


@dataclass(frozen=True)
class StepMetrics:
    status: Literal["done", "failed"]
    seconds: float
    peak_bytes: int
