from pathlib import Path

import pytest

from reelforge.modules.steps import (
    FrameCriticRequest,
    FrameTurn,
    FrameVerdict,
    best,
    run_frame_critic,
)
from tests.modules.steps.builders import write_job
from tests.modules.steps.fakes import FakeVision


def write_frames(root: Path, scenes: int = 6, *, character: bool = True) -> None:
    folder = root / "keyframes"
    folder.mkdir()
    for number in range(1, scenes + 1):
        (folder / f"scene-{number:02d}.png").write_bytes(f"frame {number}".encode())
    if character:
        (folder / "character-abc.png").write_bytes(b"character")


def judge(root: Path, vision: FakeVision, *turns: FrameTurn) -> list[FrameVerdict]:
    request = FrameCriticRequest(root / "script", root / "keyframes", vision, turns or None)
    return run_frame_critic(request)


def test_every_frame_is_asked_about_body_prompt_and_character(tmp_path: Path) -> None:
    write_job(tmp_path)
    write_frames(tmp_path)
    vision = FakeVision()

    verdicts = judge(tmp_path, vision)

    assert [verdict.scene for verdict in verdicts] == [1, 2, 3, 4, 5, 6]
    assert all(verdict.passed and verdict.round == 1 for verdict in verdicts)
    [anatomy, prompt, character] = vision.questions[:3]
    assert "a small orange cartoon octopus" in anatomy[0]
    assert "Image prompt: scene 1" in prompt[0]
    assert character[1] == [b"frame 1", b"character"]


@pytest.mark.parametrize("fault", ["anatomy", "Image prompt", "same character"])
def test_one_likely_fault_fails_the_frame(tmp_path: Path, fault: str) -> None:
    write_job(tmp_path)
    write_frames(tmp_path)

    verdicts = judge(tmp_path, FakeVision({(b"frame 2", fault)}))

    assert [verdict.scene for verdict in verdicts if not verdict.passed] == [2]


def test_without_a_reference_the_character_is_not_judged(tmp_path: Path) -> None:
    write_job(tmp_path)
    write_frames(tmp_path, character=False)
    vision = FakeVision()

    verdicts = judge(tmp_path, vision)

    assert [verdict.other_character for verdict in verdicts] == [None] * 6
    assert len(vision.questions) == 12


def test_only_the_asked_scenes_are_judged(tmp_path: Path) -> None:
    write_job(tmp_path)
    write_frames(tmp_path)

    [verdict] = judge(tmp_path, FakeVision(), FrameTurn(scene=4, round=2, seed=1042))

    assert (verdict.scene, verdict.round, verdict.seed) == (4, 2, 1042)


def verdict_of(round_number: int, doubt: float) -> FrameVerdict:
    return FrameVerdict(
        scene=1,
        round=round_number,
        seed=42,
        broken_anatomy=doubt,
        misses_prompt=0.1,
        other_character=None,
        passed=doubt <= 0.5,
    )


def test_the_best_frame_is_the_least_doubtful_and_the_earlier_on_a_tie() -> None:
    assert best([verdict_of(1, 0.9), verdict_of(2, 0.7), verdict_of(3, 0.8)]).round == 2
    assert best([verdict_of(1, 0.9), verdict_of(2, 0.9)]).round == 1
