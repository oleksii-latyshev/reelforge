from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, Field

from reelforge.modules.steps.domain.script import MAX_SCENES, Script

LIKELY = 0.5
BEST_SCORE = 10
ANSWER = " Answer with one word, yes or no."
CHECKER_PROMPT = (
    "You check scripts for vertical explainer videos of 30 to 45 seconds. "
    "Be strict and answer each question with yes or no."
)


class Problem(BaseModel):
    scene: int | None = Field(
        ge=1, le=MAX_SCENES, description="The number of the scene; null for the whole script."
    )
    text: str = Field(description="What the check found, to read after the scene's number.")


@dataclass(frozen=True)
class Check:
    scene: int | None
    question: str
    fault_when: Literal["yes", "no"]
    problem: str

    def fault(self, chance_of_yes: float) -> float:
        return chance_of_yes if self.fault_when == "yes" else 1 - chance_of_yes


@dataclass(frozen=True)
class Finding:
    check: Check
    fault: float


def scene_checks(number: int) -> list[Check]:
    narration = f"the narration of scene {number}"
    checks = [
        Check(
            number,
            f"Is anything in {narration} factually wrong?",
            "yes",
            "says something that is wrong",
        ),
        Check(
            number,
            f"Does {narration} help to explain the topic?",
            "no",
            "does not help to explain the topic",
        ),
    ]
    if number > 1:
        repeats = f"Does {narration} only repeat what an earlier scene already said?"
        checks.append(Check(number, repeats, "yes", "repeats an earlier scene"))
    return checks


def opening_checks() -> list[Check]:
    narration = "the narration of scene 1"
    return [
        Check(
            1,
            f"Would {narration} make a viewer who is scrolling stop and want to know more?",
            "no",
            "does not make a viewer stop",
        ),
        Check(
            1,
            f"Does {narration} open with something surprising, such as a question, "
            "a contradiction or an unexpected fact?",
            "no",
            "opens without a question or a surprise",
        ),
    ]


def ending_checks(last: int) -> list[Check]:
    narration = f"the narration of scene {last}"
    return [
        Check(
            last,
            f"Does {narration} close the video with a conclusion that answers the topic?",
            "no",
            "does not end with an answer to the topic",
        ),
        Check(
            last,
            f"Does {narration} say something more memorable than a general statement such as "
            "that nature is amazing?",
            "no",
            "ends with a general statement",
        ),
    ]


def narration_text(script: Script) -> str:
    scenes = [f"Scene {n}: {scene.narration}" for n, scene in enumerate(script.scenes, start=1)]
    return "\n".join([f"Topic: {script.topic}", *scenes])


def instructions_check(script: Script, instructions: str) -> Check:
    pictures = "\n".join(
        f"Scene {n}: {scene.image_prompt}" for n, scene in enumerate(script.scenes, start=1)
    )
    question = (
        f"The pictures:\n{pictures}\n\nThe user's instructions:\n{instructions}\n\n"
        "Does the script follow them?"
    )
    return Check(None, question, "no", "does not follow your instructions")


def script_checks(script: Script, instructions: str = "") -> list[Check]:
    last = len(script.scenes)
    checks = [check for number in range(1, last + 1) for check in scene_checks(number)]
    checks += opening_checks() + ending_checks(last)
    if instructions:
        checks.append(instructions_check(script, instructions))
    return checks


def score(findings: Sequence[Finding]) -> int:
    return max(1, round(BEST_SCORE - sum(finding.fault for finding in findings)))


def weakest_scene(findings: Sequence[Finding]) -> int:
    faults: defaultdict[int, float] = defaultdict(float)
    for finding in findings:
        if finding.check.scene is not None:
            faults[finding.check.scene] += finding.fault
    return max(faults, key=lambda number: faults[number])


def problems(findings: Sequence[Finding]) -> list[Problem]:
    found = [finding.check for finding in findings if finding.fault > LIKELY]
    return [Problem(scene=check.scene, text=check.problem) for check in found]
