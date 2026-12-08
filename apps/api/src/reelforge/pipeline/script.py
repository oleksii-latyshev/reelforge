"""Step 1, `script`: a topic becomes `script/script.json`."""

import os
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, Field, ValidationError, model_validator

from reelforge.providers.llm import LLMProvider

MIN_SCENES = 6
MAX_SCENES = 8
MIN_SECONDS = 30
MAX_SECONDS = 45
# Estimated narration pace (about 150 words a minute). Replace it with the measured Kokoro pace
# once the voice step exists.
WORDS_PER_SECOND = 2.5
MAX_ATTEMPTS = 3


class ScriptError(Exception):
    """The step failed; the message says why and is shown to the user."""


class Scene(BaseModel):
    narration: str = Field(min_length=1)
    image_prompt: str = Field(min_length=1)
    motion: Literal["parallax", "video"] = "parallax"


class Script(BaseModel):
    """`script.json`, the only hand-editable artifact (docs/architecture/pipeline.md)."""

    topic: str = Field(min_length=1)
    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[Scene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)


class DraftScene(BaseModel):
    narration: str = Field(min_length=1)
    image_prompt: str = Field(min_length=1)


class Draft(BaseModel):
    """What the model writes. Topic and motion are set by the step, not the model."""

    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[DraftScene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)

    @model_validator(mode="after")
    def fits_video_length(self) -> Self:
        words = sum(len(scene.narration.split()) for scene in self.scenes)
        seconds = words / WORDS_PER_SECOND
        if not MIN_SECONDS <= seconds <= MAX_SECONDS:
            raise ValueError(
                f"the narration has {words} words in total, about {seconds:.0f} s spoken; "
                f"it must have {MIN_SECONDS * WORDS_PER_SECOND:.0f}–"
                f"{MAX_SECONDS * WORDS_PER_SECOND:.0f} words"
            )
        return self


SYSTEM_PROMPT = f"""You write scripts for vertical explainer videos of {MIN_SECONDS}–{MAX_SECONDS} \
seconds.
Return JSON only, matching the given schema.
- character: one recurring character, described visually so an image model can draw it the same \
way in every scene.
- style: one visual style for every image, such as "soft 3D illustration, warm light".
- scenes: {MIN_SCENES} to {MAX_SCENES} scenes. The narrations together have \
{MIN_SECONDS * WORDS_PER_SECOND:.0f} to {MAX_SECONDS * WORDS_PER_SECOND:.0f} words, so each scene \
has one or two short spoken sentences.
- image_prompt: what the image shows in that scene, without repeating the character or style.
- Write in English. Make the first scene a hook and the last a payoff."""


def generate_script(topic: str, llm: LLMProvider, max_attempts: int = MAX_ATTEMPTS) -> Script:
    """Ask the model for a script, retrying invalid answers, and unload the model afterwards."""
    schema = Draft.model_json_schema()
    prompt = f"Topic: {topic}"
    error = ""
    try:
        for _ in range(max_attempts):
            answer = llm.generate_json(SYSTEM_PROMPT, prompt, schema)
            try:
                draft = Draft.model_validate_json(answer)
            except ValidationError as invalid:
                error = _summary(invalid)
                prompt = (
                    f"Topic: {topic}\n\nYour previous answer was rejected: {error}. "
                    "Write the script again."
                )
                continue
            return Script(
                topic=topic,
                character=draft.character,
                style=draft.style,
                scenes=[Scene(**scene.model_dump()) for scene in draft.scenes],
            )
    finally:
        llm.unload()
    raise ScriptError(
        f"The model returned no valid script in {max_attempts} attempts. Last problem: {error}."
    )


def write_script(script: Script, job_dir: Path) -> Path:
    """Write `script/script.json` atomically: a temporary file, then a rename."""
    path = job_dir / "script" / "script.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(script.model_dump_json(indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, path)
    return path


def run(topic: str, job_dir: Path, llm: LLMProvider) -> Path:
    return write_script(generate_script(topic, llm), job_dir)


def _summary(error: ValidationError) -> str:
    problems = []
    for item in error.errors(include_url=False):
        where = ".".join(str(part) for part in item["loc"])
        problems.append(f"{where}: {item['msg']}" if where else item["msg"])
    return "; ".join(problems)
