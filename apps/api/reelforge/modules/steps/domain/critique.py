from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from reelforge.modules.steps.domain.checks import Problem
from reelforge.modules.steps.domain.script import MAX_SCENES, Script

Role = Literal["critic"]
ANSWER_FILE = "answer.json"
MAX_NOTES = 600


class NotesDraft(BaseModel):
    model_config = ConfigDict(title="Draft")

    notes: str = Field(
        min_length=1,
        max_length=MAX_NOTES,
        description="What to change, most important first, so the writer can act on it.",
    )


class Critique(BaseModel):
    model_config = ConfigDict(title="Critique")

    score: int = Field(ge=1, le=10, description="10, less a point for every check that fails.")
    weakest_scene: int = Field(ge=1, le=MAX_SCENES, description="The number of the weakest scene.")
    problems: list[Problem] = Field([], description="The checks that failed.")
    notes: str = Field(min_length=1, max_length=MAX_NOTES, description="What to change.")
    pass_score: int
    passed: bool


SYSTEM_PROMPT = """You are the critic of scripts for vertical explainer videos of \
30\u201345 seconds.
Return JSON only, matching the given schema.
- The script was checked, and the problems found are listed after it. They decide what you write \
about. With no problem listed, name the one change that would help most.
- notes: two to four short sentences, most important first, each naming a scene and saying what to \
change. Give the right fact when one is wrong. Do not rewrite the script."""


def system_prompt(instructions: str = "") -> str:
    if not instructions:
        return SYSTEM_PROMPT
    return (
        f"{SYSTEM_PROMPT}\n\nThe user's instructions for judging this video. Follow them as long "
        f"as the rules above still hold:\n{instructions}"
    )


def notes_request(script: Script, found: list[Problem]) -> str:
    lines = [
        f"- {'The script' if problem.scene is None else f'Scene {problem.scene}'} {problem.text}."
        for problem in found
    ]
    return f"{script_text(script)}\n\nProblems found:\n" + ("\n".join(lines) or "None.")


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
