import json
from pathlib import Path

import pytest

from reelforge.modules.providers import LLMError
from reelforge.modules.steps import Script, ScriptError, ScriptRequest, run_script
from reelforge.modules.steps.domain.script import SYSTEM_PROMPT, ScriptDraft
from reelforge.modules.steps.service.script import generate_script
from tests.modules.steps.builders import draft, draft_with_narration
from tests.modules.steps.fakes import BrokenLLM, FakeLLM


def test_valid_answer_becomes_a_script() -> None:
    llm = FakeLLM(draft())

    script = generate_script("Why octopuses have three hearts", llm)

    assert script.topic == "Why octopuses have three hearts"
    assert len(script.scenes) == 6
    assert all(scene.motion == "parallax" for scene in script.scenes)


def test_the_model_does_not_write_the_seed() -> None:
    schema = ScriptDraft.model_json_schema()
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


WHOLE = "An octopus has three hearts, and two of them stop beating each time it swims away to hunt."


@pytest.mark.parametrize(
    ("written", "kept"),
    [
        (f"{WHOLE} What do you think? Do\u00a0", f"{WHOLE} What do you think?"),
        (f"{WHOLE} It pumps 3.5", WHOLE),
        (f"Bees collect nectar. {WHOLE[:-3]}", "Bees collect nectar."),
        (f"{WHOLE} ", WHOLE),
        (f"{WHOLE[:-1]}!”", f"{WHOLE[:-1]}!”"),
        (f"{WHOLE[:-1]}…", f"{WHOLE[:-1]}…"),
    ],
)
def test_an_unfinished_last_sentence_is_dropped(written: str, kept: str) -> None:
    llm = FakeLLM(draft_with_narration(written))

    script = generate_script("topic", llm)

    assert script.scenes[3].narration == kept
    assert len(llm.prompts) == 1


@pytest.mark.parametrize(
    ("written", "ending"),
    [
        (f"{WHOLE[:-1]} and to the n", "to hunt and to the n"),
        (" " * 90, ""),
    ],
)
def test_a_scene_without_a_whole_sentence_is_written_again(written: str, ending: str) -> None:
    llm = FakeLLM(draft_with_narration(written), draft())

    generate_script("topic", llm)

    assert "scenes.3.narration" in llm.prompts[1]
    assert "stops in mid-sentence" in llm.prompts[1]
    assert f'{ending}";' in llm.prompts[1]


def with_shots(*shots: str) -> str:
    answer = json.loads(draft(scenes=len(shots)))
    for scene, shot in zip(answer["scenes"], shots, strict=True):
        scene["shot"] = shot
    return json.dumps(answer)


def test_the_shot_opens_the_image_prompt() -> None:
    script = generate_script("topic", FakeLLM(draft()))

    assert [scene.image_prompt for scene in script.scenes] == [
        "Extreme wide shot: a reef",
        "Wide shot: a reef",
        "Low angle shot: a reef",
        "Overhead shot: a reef",
        "Side view: a reef",
        "Close-up: a reef",
    ]


def test_a_shot_repeated_in_the_image_prompt_is_not_doubled() -> None:
    answer = json.loads(draft())
    answer["scenes"][0]["image_prompt"] = "Wide shot: a reef"

    script = generate_script("topic", FakeLLM(json.dumps(answer)))

    assert script.scenes[0].image_prompt == "Extreme wide shot: a reef"


@pytest.mark.parametrize(
    ("shots", "reason"),
    [
        (
            ("wide shot", "wide shot", "close-up", "side view", "overhead shot", "overhead shot"),
            "same shot as the scene before them: 2, 6",
        ),
        (
            ("wide shot", "close-up", "side view", "wide shot", "close-up", "side view"),
            "3 different shots; use at least 4",
        ),
    ],
)
def test_shots_that_do_not_change_are_written_again(shots: tuple[str, ...], reason: str) -> None:
    llm = FakeLLM(with_shots(*shots), draft())

    generate_script("topic", llm)

    assert len(llm.prompts) == 2
    assert reason in llm.prompts[1]


def test_provider_error_fails_at_once() -> None:
    llm = BrokenLLM()

    with pytest.raises(LLMError, match="ollama serve"):
        generate_script("topic", llm)


def test_run_writes_script_json(tmp_path: Path) -> None:
    llm = FakeLLM(draft(scenes=8, words_per_scene=12))
    path = run_script(ScriptRequest("topic", tmp_path / "node", llm))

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
