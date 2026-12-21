from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.providers import LLMProvider
from reelforge.modules.steps.domain.critique import (
    Critique,
    CritiqueDraft,
    script_text,
    system_prompt,
)
from reelforge.modules.steps.domain.problems import WeakestSceneError, problems_summary
from reelforge.modules.steps.domain.requests import AgentRequest
from reelforge.modules.steps.domain.script import MAX_ATTEMPTS, Script
from reelforge.modules.steps.errors import CritiqueRejectedError, UnknownAgentRoleError
from reelforge.modules.steps.infra.documents import read_script, write_answer


def parse_draft(answer: str, scenes: int) -> CritiqueDraft:
    draft = CritiqueDraft.model_validate_json(answer)
    if draft.weakest_scene > scenes:
        raise WeakestSceneError(draft.weakest_scene, scenes)
    return draft


def critique(script: Script, llm: LLMProvider, pass_score: int, instructions: str = "") -> Critique:
    schema = CritiqueDraft.model_json_schema()
    system = system_prompt(instructions)
    script_prompt = script_text(script)
    prompt = script_prompt
    error = ""
    for _ in range(MAX_ATTEMPTS):
        answer = llm.generate_json(system, prompt, schema)
        try:
            draft = parse_draft(answer, len(script.scenes))
        except (ValidationError, WeakestSceneError) as invalid:
            error = problems_summary(invalid)
            prompt = (
                f"{script_prompt}\n\nYour previous answer:\n{answer}\n\n"
                f"It was rejected: {error}. Return the corrected answer."
            )
            continue
        return Critique(
            **draft.model_dump(), pass_score=pass_score, passed=draft.score >= pass_score
        )
    raise CritiqueRejectedError(MAX_ATTEMPTS, error)


def run_agent(request: AgentRequest) -> Path:
    if request.role != "critic":
        raise UnknownAgentRoleError(request.role)
    script = read_script(request.script)
    answer = critique(script, request.llm, request.pass_score, request.instructions)
    return write_answer(answer, request.folder)
