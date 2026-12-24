import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from reelforge.modules.steps.domain.problems import NarrationLengthError, UnfinishedNarrationError
from reelforge.modules.steps.domain.shots import MIN_SHOTS, Shot, check_shots, directed

MIN_SCENES = 6
MAX_SCENES = 8
MIN_SECONDS = 30
MAX_SECONDS = 45
WORDS_PER_SECOND = 3.0
MIN_WORDS = round(MIN_SECONDS * WORDS_PER_SECOND)
MAX_WORDS = round(MAX_SECONDS * WORDS_PER_SECOND)
TARGET_WORDS = (MIN_WORDS + MAX_WORDS) // 2
NARRATION_MIN_CHARS = 90
NARRATION_MAX_CHARS = 130
SENTENCE_END = re.compile(r"[.!?\u2026][\"'\u201d\u2019)]*(?=\s|$)")
CUT_ENDING_CHARS = 30
MAX_ATTEMPTS = 3
DEFAULT_SEED = 42


class Scene(BaseModel):
    narration: str = Field(min_length=1)
    image_prompt: str = Field(min_length=1)
    motion: Literal["parallax", "video"] = "parallax"
    seed: int = DEFAULT_SEED


class Script(BaseModel):
    topic: str = Field(min_length=1)
    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[Scene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)


def whole_sentences(narration: str) -> str:
    text = narration.strip()
    end = max((match.end() for match in SENTENCE_END.finditer(text)), default=0)
    if end == 0:
        raise UnfinishedNarrationError(text[-CUT_ENDING_CHARS:], NARRATION_MAX_CHARS)
    return text[:end]


class DraftScene(BaseModel):
    narration: str = Field(min_length=NARRATION_MIN_CHARS, max_length=NARRATION_MAX_CHARS)
    shot: Shot
    image_prompt: str = Field(min_length=1)

    @field_validator("narration")
    @classmethod
    def ends_with_a_whole_sentence(cls, narration: str) -> str:
        return whole_sentences(narration)

    def scene(self) -> Scene:
        return Scene(narration=self.narration, image_prompt=directed(self.shot, self.image_prompt))


class ScriptDraft(BaseModel):
    model_config = ConfigDict(title="Draft")

    character: str = Field(min_length=1)
    style: str = Field(min_length=1)
    scenes: list[DraftScene] = Field(min_length=MIN_SCENES, max_length=MAX_SCENES)

    @model_validator(mode="after")
    def fits_video_length(self) -> Self:
        words = sum(len(scene.narration.split()) for scene in self.scenes)
        if not MIN_WORDS <= words <= MAX_WORDS:
            raise NarrationLengthError(
                words,
                words / WORDS_PER_SECOND,
                (MIN_WORDS, MAX_WORDS),
                round((TARGET_WORDS - words) / len(self.scenes)),
            )
        return self

    @model_validator(mode="after")
    def shots_change(self) -> Self:
        check_shots([scene.shot for scene in self.scenes])
        return self


SYSTEM_PROMPT = f"""You write scripts for vertical explainer videos of \
{MIN_SECONDS}\u2013{MAX_SECONDS} seconds.
Return JSON only, matching the given schema.
- character: one recurring character in 15\u201330 words, only what can be seen, so an image model \
draws it the same way in every scene: what it is, its colours, its clothing or markings and one \
distinctive detail, such as "a small orange cartoon octopus with large round black eyes, a teal \
bandana and a white spot on its forehead". Choose one that belongs to the topic; the octopus is \
only an example. No mood, personality or actions.
- style: one visual style for every image, such as "soft 3D illustration, warm light".
- scenes: {MIN_SCENES} to {MAX_SCENES} scenes.
- narration: two spoken sentences of 18\u201322 words together. All narrations together have \
{MIN_WORDS}\u2013{MAX_WORDS} words.
- shot: how the camera sees the scene. Never use the same shot in two scenes in a row, and use at \
least {MIN_SHOTS} different shots. Use a close-up when the narration is about one detail.
- image_prompt: a picture that tells the narration of that scene to a viewer without sound, in \
two short sentences. First the event the narration is about, caught while it happens: the \
character does it, or it happens to the character, or the character handles the thing it is \
about. Call the character only by what it is ("the octopus"). Then the place where this really \
happens, with one or two things that stand there. A character that only sits, stands, looks or \
rests tells nothing. When two scenes tell the same event, show an earlier or a later moment of \
it, or go closer. Write only what a camera can see: no feelings, text, labels, arrows, diagrams \
or numbers. Do not describe the character's looks again, and do not repeat the shot or the \
style.
- Write in English. Make the first scene a hook and the last a payoff."""


def system_prompt(instructions: str = "") -> str:
    if not instructions:
        return SYSTEM_PROMPT
    return (
        f"{SYSTEM_PROMPT}\n\nThe user's instructions for this video. Follow them as long as the "
        f"rules above still hold:\n{instructions}"
    )


@dataclass(frozen=True)
class Feedback:
    script: Script
    score: int
    notes: str


def request(topic: str, feedback: Feedback | None) -> str:
    if feedback is None:
        return f"Topic: {topic}"
    scenes = {"__all__": {"narration", "image_prompt"}}
    previous = feedback.script.model_dump_json(
        indent=2, include={"character": True, "style": True, "scenes": scenes}
    )
    return (
        f"Topic: {topic}\n\nYour previous script:\n{previous}\n\n"
        f"A critic scored it {feedback.score} of 10 and wrote:\n{feedback.notes}\n\n"
        "Write the script again: fix what the notes name and keep what works."
    )


def script_path(folder: Path) -> Path:
    return folder / "script.json"
