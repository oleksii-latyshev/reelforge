from pathlib import Path

from pydantic import BaseModel

from reelforge.modules.steps import FrameVerdict, best, keyframe_path, write_atomic
from reelforge.modules.workflows.infra.rounds import LOOP_FILE, ROUNDS, Measured


class SceneRounds(BaseModel):
    key: str
    verdicts: list[FrameVerdict] = []

    def settled(self, max_rounds: int) -> bool:
        return len(self.verdicts) >= max_rounds or any(item.passed for item in self.verdicts)


class FrameLoopState(BaseModel):
    max_rounds: int
    scenes: list[SceneRounds]
    metrics: dict[str, Measured] = {}
    ended: bool = False


def read_state(folder: Path) -> FrameLoopState | None:
    path = folder / LOOP_FILE
    if not path.exists():
        return None
    return FrameLoopState.model_validate_json(path.read_text(encoding="utf-8"))


def write_state(folder: Path, state: FrameLoopState) -> None:
    write_atomic(folder / LOOP_FILE, state.model_dump_json(indent=2) + "\n")


def start(folder: Path, keys: list[str], max_rounds: int) -> FrameLoopState:
    before = read_state(folder)
    known = dict(enumerate(before.scenes)) if before else {}
    scenes = [
        known[number] if number in known and known[number].key == key else SceneRounds(key=key)
        for number, key in enumerate(keys)
    ]
    metrics = before.metrics if before and not before.ended else {}
    return FrameLoopState(max_rounds=max_rounds, scenes=scenes, metrics=metrics)


def judged_frame(folder: Path, verdict: FrameVerdict) -> Path:
    return keyframe_path(folder / ROUNDS / f"{verdict.round:02d}", verdict.scene)


def record(folder: Path, state: FrameLoopState, verdict: FrameVerdict, frame: Path) -> None:
    write_atomic(judged_frame(folder, verdict), frame.read_bytes())
    state.scenes[verdict.scene - 1].verdicts.append(verdict)
    write_state(folder, state)


def is_judged(folder: Path, scene: SceneRounds, frame: Path) -> bool:
    drawn = frame.read_bytes()
    return any(judged_frame(folder, item).read_bytes() == drawn for item in scene.verdicts)


def keep_best(folder: Path, scene: SceneRounds, frame: Path) -> None:
    kept = judged_frame(folder, best(scene.verdicts)).read_bytes()
    if not frame.exists() or frame.read_bytes() != kept:
        write_atomic(frame, kept)
