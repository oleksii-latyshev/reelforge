from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from reelforge.modules.steps.domain.script import MAX_SCENES, Script

Role = Literal["critic"]
ANSWER_FILE = "answer.json"
MAX_NOTES = 600


class CritiqueDraft(BaseModel):
    model_config = ConfigDict(title="Draft")

    score: int = Field(ge=1, le=10, description="How good the script is, from 1 to 10.")
    weakest_scene: int = Field(ge=1, le=MAX_SCENES, description="The number of the weakest scene.")
    notes: str = Field(
        min_length=1,
        max_length=MAX_NOTES,
        description="What to change, most important first, so the writer can act on it.",
    )


class Critique(CritiqueDraft):
    model_config = ConfigDict(title="Critique")

    pass_score: int
    passed: bool


SYSTEM_PROMPT = """You are the critic of scripts for vertical explainer videos of \
30\u201345 seconds.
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
