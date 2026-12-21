"""The `agent` step: a language model with a role reads the script and answers in a fixed shape.

The only role is the critic: it scores the script from 1 to 10 and writes notes the writer can act
on (docs/architecture/pipeline.md › Agents). The answer is `answer.json` in the node's folder.
"""

from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from reelforge.pipeline.files import write_atomic
from reelforge.pipeline.script import MAX_ATTEMPTS, MAX_SCENES, Script, read_script
from reelforge.providers.llm import LLMProvider

Role = Literal["critic"]
ANSWER_FILE = "answer.json"
MAX_NOTES = 600


class AgentError(Exception):
    """The step failed; the message says why and is shown to the user."""


class Draft(BaseModel):
    """What the critic writes. Whether the script passes is decided by the step, not the model."""

    score: int = Field(ge=1, le=10, description="How good the script is, from 1 to 10.")
    weakest_scene: int = Field(ge=1, le=MAX_SCENES, description="The number of the weakest scene.")
    notes: str = Field(
        min_length=1,
        max_length=MAX_NOTES,
        description="What to change, most important first, so the writer can act on it.",
    )


class Critique(Draft):
    """`answer.json`: the critic's answer and whether the score reaches the pass score."""

    pass_score: int
    passed: bool


SYSTEM_PROMPT = """You are the critic of scripts for vertical explainer videos of 30–45 seconds.
Return JSON only, matching the given schema.
- score: from 1 to 10. 10 means nothing worth changing; 7 a good script with one clear weakness; \
4 or less a script that misses the topic or is hard to follow. Be strict: most first drafts score \
5 to 7.
- Judge the hook of the first scene, one clear idea per scene, facts that are right, plain spoken \
English, a payoff in the last scene, and image prompts that show what the narration says.
- weakest_scene: the number of the scene that most needs work.
- notes: two to four short sentences, most important first, each naming a scene and saying what to \
change. Do not rewrite the script."""


def system_prompt(instructions: str = "") -> str:
    """Reelforge's rules for the critic, then the user's own, which may not break them."""
    if not instructions:
        return SYSTEM_PROMPT
    return (
        f"{SYSTEM_PROMPT}\n\nThe user's instructions for judging this video. Follow them as long "
        f"as the rules above still hold:\n{instructions}"
    )


def script_text(script: Script) -> str:
    lines = [
        f"Topic: {script.topic}",
        f"Character: {script.character}",
        f"Style: {script.style}",
    ]
    for number, scene in enumerate(script.scenes, start=1):
        lines += [
            f"Scene {number}",
            f"  Narration: {scene.narration}",
            f"  Image: {scene.image_prompt}",
        ]
    return "\n".join(lines)


def critique(
    script: Script,
    llm: LLMProvider,
    pass_score: int,
    instructions: str = "",
    max_attempts: int = MAX_ATTEMPTS,
) -> Critique:
    """Ask the model to score the script, retrying invalid answers."""
    schema = Draft.model_json_schema()
    system = system_prompt(instructions)
    script_prompt = script_text(script)
    prompt = script_prompt
    error = ""
    for _ in range(max_attempts):
        answer = llm.generate_json(system, prompt, schema)
        try:
            draft = Draft.model_validate_json(answer)
            if draft.weakest_scene > len(script.scenes):
                raise ValueError(
                    f"weakest_scene is {draft.weakest_scene}, but the script has "
                    f"{len(script.scenes)} scenes"
                )
        except ValueError as invalid:  # a ValidationError is one too
            error = _summary(invalid)
            prompt = (
                f"{script_prompt}\n\nYour previous answer:\n{answer}\n\n"
                f"It was rejected: {error}. Return the corrected answer."
            )
            continue
        return Critique(
            **draft.model_dump(), pass_score=pass_score, passed=draft.score >= pass_score
        )
    raise AgentError(
        f"The critic returned no valid answer in {max_attempts} attempts. Last problem: {error}."
    )


def read_answer(folder: Path) -> Critique:
    return Critique.model_validate_json((folder / ANSWER_FILE).read_text(encoding="utf-8"))


def run(
    script_folder: Path,
    folder: Path,
    llm: LLMProvider,
    role: Role,
    pass_score: int,
    instructions: str = "",
) -> Path:
    if role != "critic":
        raise AgentError(f"The agent role '{role}' is not known.")
    answer = critique(read_script(script_folder), llm, pass_score, instructions)
    return write_atomic(folder / ANSWER_FILE, answer.model_dump_json(indent=2) + "\n")


def _summary(error: ValueError) -> str:
    if not isinstance(error, ValidationError):
        return str(error)
    problems = []
    for item in error.errors(include_url=False):
        where = ".".join(str(part) for part in item["loc"])
        problems.append(f"{where}: {item['msg']}" if where else item["msg"])
    return "; ".join(problems)
