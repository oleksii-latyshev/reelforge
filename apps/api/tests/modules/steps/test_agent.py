import json
from pathlib import Path

import pytest

from reelforge.modules.providers import LLMError
from reelforge.modules.steps import (
    ANSWER_FILE,
    AgentError,
    AgentRequest,
    Critique,
    Script,
    run_agent,
)
from reelforge.modules.steps.domain.checks import Problem
from reelforge.modules.steps.domain.critique import SYSTEM_PROMPT
from reelforge.modules.steps.domain.script import Scene
from reelforge.modules.steps.infra.documents import read_answer, write_script
from reelforge.modules.steps.service.agent import critique
from tests.modules.steps.fakes import BrokenLLM, FakeLLM

SCRIPT = Script(
    topic="Why octopuses have three hearts",
    character="a small orange cartoon octopus",
    style="soft 3D illustration",
    scenes=[Scene(narration=f"Narration {n}.", image_prompt=f"Prompt {n}.") for n in range(1, 7)],
)


NOTES = json.dumps({"notes": "Scene 2 needs a fact."})


@pytest.mark.parametrize(("pass_score", "passed"), [(8, True), (9, False)])
def test_every_failed_check_takes_a_point(pass_score: int, passed: bool) -> None:
    llm = FakeLLM(NOTES, faults=("scene 2 factually wrong", "scene 6 only repeat"))

    result = critique(SCRIPT, llm, pass_score)

    assert result == Critique(
        score=8,
        weakest_scene=2,
        problems=[
            Problem(scene=2, text="says something that is wrong"),
            Problem(scene=6, text="repeats an earlier scene"),
        ],
        notes="Scene 2 needs a fact.",
        pass_score=pass_score,
        passed=passed,
    )


def test_a_script_without_problems_scores_10() -> None:
    llm = FakeLLM(NOTES)

    result = critique(SCRIPT, llm, pass_score=10)

    assert (result.score, result.problems, result.passed) == (10, [], True)
    assert llm.prompts[0].endswith("Problems found:\nNone.")


def test_the_score_never_falls_below_1() -> None:
    assert critique(SCRIPT, FakeLLM(NOTES, faults=("scene",)), pass_score=8).score == 1


def test_the_weakest_scene_has_the_most_faults() -> None:
    llm = FakeLLM(NOTES, faults=("scene 2 factually wrong", "scene 4"))

    assert critique(SCRIPT, llm, pass_score=8).weakest_scene == 4


def test_every_question_comes_with_the_whole_narration_and_no_pictures() -> None:
    llm = FakeLLM(NOTES)

    critique(SCRIPT, llm, pass_score=8)

    assert len(llm.questions) == 21
    assert all("Topic: Why octopuses have three hearts" in asked for asked in llm.questions)
    assert all("Scene 6: Narration 6." in asked for asked in llm.questions)
    assert not any("Prompt 6." in asked for asked in llm.questions)
    assert all(asked.endswith("Answer with one word, yes or no.") for asked in llm.questions)


def test_the_notes_are_written_from_the_problems() -> None:
    llm = FakeLLM(NOTES, faults=("scene 3 factually wrong",))

    critique(SCRIPT, llm, pass_score=8)

    assert "Problems found:\n- Scene 3 says something that is wrong." in llm.prompts[0]
    assert llm.systems == [SYSTEM_PROMPT]


@pytest.mark.parametrize(
    ("bad", "reason"), [("not json", "Invalid JSON"), (json.dumps({"notes": ""}), "notes")]
)
def test_invalid_notes_are_asked_again_with_the_reason(bad: str, reason: str) -> None:
    llm = FakeLLM(bad, NOTES)

    assert critique(SCRIPT, llm, pass_score=8).notes == "Scene 2 needs a fact."
    assert "Your previous answer" in llm.prompts[1]
    assert reason in llm.prompts[1]


def test_the_step_fails_after_bounded_attempts() -> None:
    with pytest.raises(AgentError, match="no valid answer in 3 attempts"):
        critique(SCRIPT, FakeLLM("{}", "{}", "{}"), pass_score=8)


def test_a_provider_error_fails_at_once() -> None:
    with pytest.raises(LLMError):
        critique(SCRIPT, BrokenLLM(), pass_score=8)


def test_instructions_are_one_more_check_and_go_into_the_notes() -> None:
    llm = FakeLLM(NOTES, faults=("Judge the jokes.",))

    result = critique(SCRIPT, llm, pass_score=8, instructions="Judge the jokes.")

    assert (result.score, result.weakest_scene) == (9, 1)
    assert result.problems == [Problem(scene=None, text="does not follow your instructions")]
    assert "Scene 6: Prompt 6." in llm.questions[-1]
    assert "- The script does not follow your instructions." in llm.prompts[0]
    assert llm.systems[0].startswith(SYSTEM_PROMPT)
    assert llm.systems[0].endswith("Judge the jokes.")


def test_run_writes_the_answer(tmp_path: Path) -> None:
    write_script(SCRIPT, tmp_path / "script")

    request = AgentRequest(tmp_path / "script", tmp_path / "critic", FakeLLM(NOTES), "critic", 8)
    path = run_agent(request)

    assert path == tmp_path / "critic" / ANSWER_FILE
    assert read_answer(tmp_path / "critic").passed


def test_an_answer_from_before_the_checks_is_still_read(tmp_path: Path) -> None:
    old = {"score": 8, "weakest_scene": 2, "notes": "More.", "pass_score": 9, "passed": False}
    (tmp_path / ANSWER_FILE).write_text(json.dumps(old), encoding="utf-8")

    assert read_answer(tmp_path).problems == []
