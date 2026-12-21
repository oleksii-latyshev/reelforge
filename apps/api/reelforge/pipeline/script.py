"""Step 1, `script`: a topic becomes `script.json` in the node's folder."""

from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, Field, ValidationError, model_validator

from reelforge.pipeline.files import write_atomic
from reelforge.providers.llm import LLMProvider

MIN_SCENES = 6
MAX_SCENES = 8
MIN_SECONDS = 30
MAX_SECONDS = 45
# Kokoro's pace measured on the M1 Pro (docs/engineering/benchmarks.md).
WORDS_PER_SECOND = 3.0
MIN_WORDS = round(MIN_SECONDS * WORDS_PER_SECOND)
MAX_WORDS = round(MAX_SECONDS * WORDS_PER_SECOND)
TARGET_WORDS = (MIN_WORDS + MAX_WORDS) // 2
# Per scene, in characters (about 5.5 per English word with its space). The minimum makes 6 scenes
# reach the minimum total; the maximum keeps most answers under the maximum total, and the word
# check below rejects the rest.
NARRATION_MIN_CHARS = 90
NARRATION_MAX_CHARS = 130
MAX_ATTEMPTS = 3
# The seed of every scene until it is regenerated without a new prompt (docs/decisions.md).
DEFAULT_SEED = 42


class ScriptError(Exception):
    """The step failed; the message says why and is shown to the user."""


class Scene(BaseModel):
    narration: str = Field(min_length=1)
    image_prompt: str = Field(min_length=1)
    motion: Literal["parallax", "video"] = "parallax"
    seed: int = DEFAULT_SEED


class Script(BaseModel):
    """`script.json`, the only hand-editable artifact (docs/architecture/pipeline.md)."""

    topic: str = Field(min_length=1)
    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[Scene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)


class DraftScene(BaseModel):
    # Ollama compiles the schema into a decoding grammar, so this length is enforced while the
    # model writes; asked for a word count, Qwen3 8B writes 20–30 % too little.
    narration: str = Field(min_length=NARRATION_MIN_CHARS, max_length=NARRATION_MAX_CHARS)
    image_prompt: str = Field(min_length=1)


class Draft(BaseModel):
    """What the model writes. Topic, motion and seed are set by the step, not the model."""

    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[DraftScene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)

    @model_validator(mode="after")
    def fits_video_length(self) -> Self:
        words = sum(len(scene.narration.split()) for scene in self.scenes)
        if not MIN_WORDS <= words <= MAX_WORDS:
            change = round((TARGET_WORDS - words) / len(self.scenes))
            direction = "longer" if change > 0 else "shorter"
            raise ValueError(
                f"the narration has {words} words in total, about {words / WORDS_PER_SECOND:.0f} s "
                f"spoken; it needs {MIN_WORDS}–{MAX_WORDS} words, so make each scene's narration "
                f"about {abs(change)} words {direction}"
            )
        return self


SYSTEM_PROMPT = f"""You write scripts for vertical explainer videos of {MIN_SECONDS}–{MAX_SECONDS} \
seconds.
Return JSON only, matching the given schema.
- character: one recurring character in 15–30 words, only what can be seen, so an image model \
draws it the same way in every scene: what it is, its colours, its clothing or markings and one \
distinctive detail, such as "a small orange cartoon octopus with large round black eyes, a teal \
bandana and a white spot on its forehead". No mood, personality or actions.
- style: one visual style for every image, such as "soft 3D illustration, warm light".
- scenes: {MIN_SCENES} to {MAX_SCENES} scenes.
- narration: two spoken sentences of 18–22 words together. All narrations together have \
{MIN_WORDS}–{MAX_WORDS} words.
- image_prompt: what the image shows in that scene, with the character in it: start with what the \
character does, calling it only by what it is ("the octopus"), then the setting. Do not describe \
the character's looks again, and do not repeat the style.
- Write in English. Make the first scene a hook and the last a payoff."""


def system_prompt(instructions: str = "") -> str:
    """Reelforge's rules, then the user's own instructions, which may not break them."""
    if not instructions:
        return SYSTEM_PROMPT
    return (
        f"{SYSTEM_PROMPT}\n\nThe user's instructions for this video. Follow them as long as the "
        f"rules above still hold:\n{instructions}"
    )


@dataclass(frozen=True)
class Feedback:
    """A critic's verdict on the previous round's script, for the writer's next round."""

    script: Script
    score: int
    notes: str


def request(topic: str, feedback: Feedback | None) -> str:
    """The writer's prompt: the topic and, after a critic's round, its script and the notes."""
    if feedback is None:
        return f"Topic: {topic}"
    # What the writer wrote: the topic, motion and seed are set by the step.
    scenes = {"__all__": {"narration", "image_prompt"}}
    previous = feedback.script.model_dump_json(
        indent=2, include={"character": True, "style": True, "scenes": scenes}
    )
    return (
        f"Topic: {topic}\n\nYour previous script:\n{previous}\n\n"
        f"A critic scored it {feedback.score} of 10 and wrote:\n{feedback.notes}\n\n"
        "Write the script again: fix what the notes name and keep what works."
    )


def generate_script(
    topic: str,
    llm: LLMProvider,
    max_attempts: int = MAX_ATTEMPTS,
    instructions: str = "",
    feedback: Feedback | None = None,
) -> Script:
    """Ask the model for a script, retrying invalid answers; `feedback` asks for a better one."""
    schema = Draft.model_json_schema()
    system = system_prompt(instructions)
    prompt = request(topic, feedback)
    error = ""
    for _ in range(max_attempts):
        answer = llm.generate_json(system, prompt, schema)
        try:
            draft = Draft.model_validate_json(answer)
        except ValidationError as invalid:
            error = _summary(invalid)
            prompt = (
                f"{request(topic, feedback)}\n\nYour previous answer:\n{answer}\n\n"
                f"It was rejected: {error}. Return the corrected script."
            )
            continue
        return Script(
            topic=topic,
            character=draft.character,
            style=draft.style,
            scenes=[Scene(**scene.model_dump()) for scene in draft.scenes],
        )
    raise ScriptError(
        f"The model returned no valid script in {max_attempts} attempts. Last problem: {error}."
    )


def write_script(script: Script, folder: Path) -> Path:
    """Write `script.json` into the folder atomically."""
    return write_atomic(script_path(folder), script.model_dump_json(indent=2) + "\n")


def script_path(folder: Path) -> Path:
    return folder / "script.json"


def read_script(folder: Path) -> Script:
    return Script.model_validate_json(script_path(folder).read_text(encoding="utf-8"))


def run(
    topic: str,
    folder: Path,
    llm: LLMProvider,
    instructions: str = "",
    feedback: Feedback | None = None,
) -> Path:
    script = generate_script(topic, llm, instructions=instructions, feedback=feedback)
    return write_script(script, folder)


def _summary(error: ValidationError) -> str:
    problems = []
    for item in error.errors(include_url=False):
        where = ".".join(str(part) for part in item["loc"])
        problems.append(f"{where}: {item['msg']}" if where else item["msg"])
    return "; ".join(problems)
