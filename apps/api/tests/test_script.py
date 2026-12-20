import json
from pathlib import Path
from typing import Any

import pytest

from reelforge.pipeline.script import (
    SYSTEM_PROMPT,
    Draft,
    Script,
    ScriptError,
    generate_script,
    run,
)
from reelforge.providers.llm import LLMError


class FakeLLM:
    """Returns the queued answers in order and records every call."""

    def __init__(self, *answers: str) -> None:
        self.answers = list(answers)
        self.prompts: list[str] = []
        self.systems: list[str] = []

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        self.prompts.append(prompt)
        self.systems.append(system)
        return self.answers.pop(0)

    def unload(self) -> None:
        pass


class BrokenLLM(FakeLLM):
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        raise LLMError("Ollama is not running. Start it with `ollama serve`.")


def draft(scenes: int = 6, words_per_scene: int = 15, word: str = "octopus") -> str:
    narration = " ".join([word] * words_per_scene)
    return json.dumps(
        {
            "character": "a small orange cartoon octopus",
            "style": "soft 3D illustration, warm light",
            "scenes": [{"narration": narration, "image_prompt": "a reef"}] * scenes,
        }
    )


def test_valid_answer_becomes_a_script() -> None:
    llm = FakeLLM(draft())

    script = generate_script("Why octopuses have three hearts", llm)

    assert script.topic == "Why octopuses have three hearts"
    assert len(script.scenes) == 6
    assert all(scene.motion == "parallax" for scene in script.scenes)


def test_the_model_does_not_write_the_seed() -> None:
    schema = Draft.model_json_schema()
    assert "seed" not in schema["properties"]
    assert "seed" not in schema["$defs"]["DraftScene"]["properties"]

    script = generate_script("topic", FakeLLM(draft()))

    assert [scene.seed for scene in script.scenes] == [42] * 6


def test_a_script_without_seeds_still_loads() -> None:
    old = generate_script("topic", FakeLLM(draft())).model_dump()
    for scene in old["scenes"]:
        del scene["seed"]

    assert all(scene.seed == 42 for scene in Script.model_validate(old).scenes)


def test_invalid_json_is_retried_with_the_reason() -> None:
    llm = FakeLLM("{not json", draft())

    generate_script("topic", llm)

    assert len(llm.prompts) == 2
    assert "{not json" in llm.prompts[1]
    assert "It was rejected: Invalid JSON" in llm.prompts[1]


@pytest.mark.parametrize(
    ("answer", "reason"),
    [
        (draft(scenes=5), "scenes"),
        (draft(scenes=9, words_per_scene=12), "scenes"),
        (draft(words_per_scene=5), "at least 90 characters"),
        (draft(words_per_scene=12), "72 words in total, about 24 s spoken"),
        (draft(words_per_scene=12), "about 7 words longer"),
        (draft(scenes=8, words_per_scene=30, word="fin"), "about 16 words shorter"),
    ],
)
def test_out_of_range_answers_fail_after_bounded_attempts(answer: str, reason: str) -> None:
    llm = FakeLLM(answer, answer, answer)

    with pytest.raises(ScriptError, match="no valid script in 3 attempts") as failure:
        generate_script("topic", llm)

    assert reason in str(failure.value)
    assert len(llm.prompts) == 3


def test_provider_error_fails_at_once() -> None:
    llm = BrokenLLM()

    with pytest.raises(LLMError, match="ollama serve"):
        generate_script("topic", llm)


def test_run_writes_script_json(tmp_path: Path) -> None:
    path = run("topic", tmp_path / "node", FakeLLM(draft(scenes=8, words_per_scene=12)))

    assert path == tmp_path / "node" / "script.json"
    assert Script.model_validate_json(path.read_text()).scenes[7].narration
    assert list(path.parent.iterdir()) == [path]


def test_instructions_are_added_to_the_rules_in_every_attempt() -> None:
    llm = FakeLLM("{}", draft())

    generate_script("Tides", llm, instructions="Use a pirate.")

    assert len(llm.systems) == 2
    for system in llm.systems:
        assert system.startswith(SYSTEM_PROMPT)
        assert system.endswith("Use a pirate.")


def test_without_instructions_the_prompt_is_the_rules_alone() -> None:
    llm = FakeLLM(draft())

    generate_script("Tides", llm)

    assert llm.systems == [SYSTEM_PROMPT]
