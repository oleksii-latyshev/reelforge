import shutil
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from reelforge.modules.steps import Critique, Script, write_atomic

LOOP_FILE = "loop.json"
ROUNDS = "rounds"
Ending = Literal["passed", "limit"]


class Measured(BaseModel):
    seconds: float
    peak_bytes: int


class Round(BaseModel):
    script: Script
    answer: Critique
    metrics: dict[str, Measured]


class LoopState(BaseModel):
    key: str
    max_rounds: int
    scores: list[int] = []
    ended: Ending | None = None
    kept: int | None = None


def read_state(folder: Path) -> LoopState | None:
    path = folder / LOOP_FILE
    if not path.exists():
        return None
    return LoopState.model_validate_json(path.read_text(encoding="utf-8"))


def write_state(folder: Path, state: LoopState) -> None:
    write_atomic(folder / LOOP_FILE, state.model_dump_json(indent=2) + "\n")


def round_path(folder: Path, number: int) -> Path:
    return folder / ROUNDS / f"{number:02d}.json"


def start(folder: Path, key: str, max_rounds: int) -> list[Round]:
    state = read_state(folder)
    if state is None or state.key != key or state.max_rounds != max_rounds:
        shutil.rmtree(folder / ROUNDS, ignore_errors=True)
        write_state(folder, LoopState(key=key, max_rounds=max_rounds))
        return []
    rounds: list[Round] = []
    while (path := round_path(folder, len(rounds) + 1)).exists():
        rounds.append(Round.model_validate_json(path.read_text(encoding="utf-8")))
    return rounds


def record(folder: Path, state: LoopState, rounds: list[Round]) -> None:
    write_atomic(round_path(folder, len(rounds)), rounds[-1].model_dump_json(indent=2) + "\n")
    write_state(folder, state.model_copy(update={"scores": [r.answer.score for r in rounds]}))


def ending(rounds: list[Round], max_rounds: int) -> Ending | None:
    if rounds and rounds[-1].answer.passed:
        return "passed"
    if len(rounds) >= max_rounds:
        return "limit"
    return None


def kept(rounds: list[Round]) -> int:
    best = max(range(len(rounds)), key=lambda index: (rounds[index].answer.score, index))
    return best + 1
