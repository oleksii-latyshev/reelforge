from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.providers import LLMProvider
from reelforge.modules.steps.domain.checks import (
    ANSWER,
    CHECKER_PROMPT,
    Finding,
    Problem,
    narration_text,
    problems,
    score,
    script_checks,
    weakest_scene,
)
from reelforge.modules.steps.domain.critique import (
    Critique,
    NotesDraft,
    notes_request,
    system_prompt,
)
from reelforge.modules.steps.domain.problems import problems_summary
from reelforge.modules.steps.domain.requests import AgentRequest
from reelforge.modules.steps.domain.script import MAX_ATTEMPTS, Script
from reelforge.modules.steps.errors import CritiqueRejectedError, UnknownAgentRoleError
from reelforge.modules.steps.infra.documents import read_script, write_answer


def judge(script: Script, llm: LLMProvider, instructions: str = "") -> list[Finding]:
    text = narration_text(script)
    findings = []
    for check in script_checks(script, instructions):
        chance = llm.chance_of_yes(CHECKER_PROMPT, f"{text}\n\n{check.question}{ANSWER}")
        findings.append(Finding(check, check.fault(chance)))
    return findings


def write_notes(
    script: Script, found: list[Problem], llm: LLMProvider, instructions: str = ""
) -> str:
    schema = NotesDraft.model_json_schema()
    system = system_prompt(instructions)
    request = notes_request(script, found)
    prompt = request
    error = ""
    for _ in range(MAX_ATTEMPTS):
        answer = llm.generate_json(system, prompt, schema)
        try:
            return NotesDraft.model_validate_json(answer).notes
        except ValidationError as invalid:
            error = problems_summary(invalid)
            prompt = (
                f"{request}\n\nYour previous answer:\n{answer}\n\n"
                f"It was rejected: {error}. Return the corrected answer."
            )
    raise CritiqueRejectedError(MAX_ATTEMPTS, error)


def critique(script: Script, llm: LLMProvider, pass_score: int, instructions: str = "") -> Critique:
    findings = judge(script, llm, instructions)
    found = problems(findings)
    points = score(findings)
    return Critique(
        score=points,
        weakest_scene=weakest_scene(findings),
        problems=found,
        notes=write_notes(script, found, llm, instructions),
        pass_score=pass_score,
        passed=points >= pass_score,
    )


def run_agent(request: AgentRequest) -> Path:
    if request.role != "critic":
        raise UnknownAgentRoleError(request.role)
    script = read_script(request.script)
    answer = critique(script, request.llm, request.pass_score, request.instructions)
    return write_answer(answer, request.folder)
