from pydantic import BaseModel, Field

from reelforge.modules.steps.domain.script import Scene, Script

LIKELY = 0.5
REDRAW_STRIDE = 1000
ANSWER = " Answer with one word, yes or no."


class FrameVerdict(BaseModel):
    scene: int = Field(ge=1, description="The number of the scene.")
    round: int = Field(ge=1, description="Which drawing of the scene this is, from 1.")
    seed: int = Field(description="The seed the frame was drawn with.")
    broken_anatomy: float = Field(ge=0, le=1, description="How likely the body is drawn wrong.")
    misses_prompt: float = Field(
        ge=0, le=1, description="How likely the frame does not show its image prompt."
    )
    other_character: float | None = Field(
        ge=0,
        le=1,
        description="How likely the character is not the one in the reference picture; "
        "null when the keyframes have no reference.",
    )
    passed: bool = Field(description="Whether no fault is more likely than not.")

    @property
    def doubt(self) -> float:
        return max(self.broken_anatomy, self.misses_prompt, self.other_character or 0)


class FrameCritique(BaseModel):
    frames: list[FrameVerdict] = Field(description="The verdict on the kept frame of every scene.")
    passed: bool = Field(description="Whether every frame passed.")


def anatomy_question(script: Script) -> str:
    return (
        f"This is a drawing of {script.character}. Is its anatomy wrong or broken anywhere?{ANSWER}"
    )


def prompt_question(scene: Scene) -> str:
    return (
        f"Image prompt: {scene.image_prompt}\n"
        f"Does the picture show what this prompt asks for?{ANSWER}"
    )


def character_question() -> str:
    return (
        "The first picture is a scene, the second is the reference of its character. Pose, camera, "
        "light and background may differ. Is it the same character, with the same species, body, "
        f"colours, markings, clothing and drawing style?{ANSWER}"
    )


def redraw_seed(scene: Scene, round_number: int) -> int:
    return scene.seed + REDRAW_STRIDE * (round_number - 1)


def best(verdicts: list[FrameVerdict]) -> FrameVerdict:
    return min(verdicts, key=lambda verdict: (not verdict.passed, verdict.doubt))


def summary(verdicts: list[FrameVerdict]) -> FrameCritique:
    return FrameCritique(frames=verdicts, passed=all(verdict.passed for verdict in verdicts))
