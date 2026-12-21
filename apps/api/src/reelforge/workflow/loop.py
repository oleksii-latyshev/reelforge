"""The rounds of a critic loop on disk (docs/architecture/pipeline.md › Loops).

Each finished round is `<critic>/rounds/NN.json`: the writer's script, the critic's answer and the
time and peak memory of both. `<critic>/loop.json` holds the loop's cache key, its round limit and,
once it ends, why it ended and which round was kept. Rounds recorded under another key are stale and
deleted, so a changed topic or param starts the loop again, while a stopped job resumes at the round
it was in.
"""

import shutil
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from reelforge.pipeline.agent import Critique
from reelforge.pipeline.files import write_atomic
from reelforge.pipeline.script import Script

LOOP_FILE = "loop.json"
ROUNDS = "rounds"
Ending = Literal["passed", "limit"]


class Measured(BaseModel):
    seconds: float
    peak_bytes: int


class Round(BaseModel):
    script: Script
    answer: Critique
    # By node id: the writer and the critic of this round.
    metrics: dict[str, Measured]


class LoopState(BaseModel):
    key: str
    max_rounds: int
    # Every finished round's score, in order.
    scores: list[int] = []
    # Set once the loop ends: whether a round passed or the limit was reached, and the round kept.
    ended: Ending | None = None
    kept: int | None = None


def read_state(folder: Path) -> LoopState | None:
    path = folder / LOOP_FILE
    if not path.exists():
        return None
    return LoopState.model_validate_json(path.read_text(encoding="utf-8"))


def write_state(folder: Path, state: LoopState) -> None:
    write_atomic(folder / LOOP_FILE, state.model_dump_json(indent=2) + "\n")


def start(folder: Path, key: str, max_rounds: int) -> list[Round]:
    """The rounds to resume from: those recorded under `key`; any others are deleted."""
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
    """Write the newest round, then the scores; a round not in loop.json yet is still read back."""
    write_atomic(round_path(folder, len(rounds)), rounds[-1].model_dump_json(indent=2) + "\n")
    write_state(folder, state.model_copy(update={"scores": [r.answer.score for r in rounds]}))


def ending(rounds: list[Round], max_rounds: int) -> Ending | None:
    """Why the loop ends after these rounds, whichever comes first; None while it goes on."""
    if rounds and rounds[-1].answer.passed:
        return "passed"
    if len(rounds) >= max_rounds:
        return "limit"
    return None


def kept(rounds: list[Round]) -> int:
    """The round whose script goes on: the one that passed, or else the best score, the later one
    on a tie (docs/decisions.md › Loop result)."""
    best = max(range(len(rounds)), key=lambda index: (rounds[index].answer.score, index))
    return best + 1


def round_path(folder: Path, number: int) -> Path:
    return folder / ROUNDS / f"{number:02d}.json"
