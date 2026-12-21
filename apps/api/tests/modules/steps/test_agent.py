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


def answer(score: int = 7, weakest: int = 2, notes: str = "Scene 2 needs a fact.") -> str:
    return json.dumps({"score": score, "weakest_scene": weakest, "notes": notes})


@pytest.mark.parametrize(("score", "passed"), [(7, False), (8, True), (10, True)])
def test_the_script_passes_at_the_pass_score(score: int, passed: bool) -> None:
    result = critique(SCRIPT, FakeLLM(answer(score)), pass_score=8)

    assert result == Critique(
        score=score, weakest_scene=2, notes="Scene 2 needs a fact.", pass_score=8, passed=passed
    )


def test_the_critic_reads_every_scene() -> None:
    llm = FakeLLM(answer())

    critique(SCRIPT, llm, pass_score=8)

    assert "Topic: Why octopuses have three hearts" in llm.prompts[0]
    assert "Scene 6\n  Narration: Narration 6.\n  Image: Prompt 6." in llm.prompts[0]
    assert llm.systems == [SYSTEM_PROMPT]


@pytest.mark.parametrize(
    ("bad", "reason"),
    [
        ("not json", "Invalid JSON"),
        (answer(score=11), "score"),
        (answer(notes=""), "notes"),
        (answer(weakest=7), "weakest_scene is 7, but the script has 6 scenes"),
    ],
)
def test_an_invalid_answer_is_asked_again_with_the_reason(bad: str, reason: str) -> None:
    llm = FakeLLM(bad, answer())

    assert critique(SCRIPT, llm, pass_score=8).score == 7
    assert "Your previous answer" in llm.prompts[1]
    assert reason in llm.prompts[1]


def test_the_step_fails_after_bounded_attempts() -> None:
    with pytest.raises(AgentError, match="no valid answer in 3 attempts"):
        critique(SCRIPT, FakeLLM("{}", "{}", "{}"), pass_score=8)


def test_a_provider_error_fails_at_once() -> None:
    with pytest.raises(LLMError):
        critique(SCRIPT, BrokenLLM(), pass_score=8)


def test_instructions_are_added_to_the_rules() -> None:
    llm = FakeLLM(answer())

    critique(SCRIPT, llm, pass_score=8, instructions="Judge the jokes.")

    assert llm.systems[0].startswith(SYSTEM_PROMPT)
    assert llm.systems[0].endswith("Judge the jokes.")


def test_run_writes_the_answer(tmp_path: Path) -> None:
    write_script(SCRIPT, tmp_path / "script")

    request = AgentRequest(
        tmp_path / "script", tmp_path / "critic", FakeLLM(answer(9)), "critic", 8
    )
    path = run_agent(request)

    assert path == tmp_path / "critic" / ANSWER_FILE
    assert read_answer(tmp_path / "critic").passed
