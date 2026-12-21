from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.steps.domain.critique import (
    Critique,
    CritiqueDraft,
    Role,
    script_text,
    system_prompt,
)
from reelforge.modules.steps.domain.problems import WeakestSceneError, problems_summary
from reelforge.modules.steps.domain.script import MAX_ATTEMPTS, Script
from reelforge.modules.steps.errors import CritiqueRejectedError, UnknownAgentRoleError
from reelforge.modules.steps.infra.documents import read_script, write_answer
from reelforge.providers.llm import LLMProvider


def parse_draft(answer: str, scenes: int) -> CritiqueDraft:
    draft = CritiqueDraft.model_validate_json(answer)
    if draft.weakest_scene > scenes:
        raise WeakestSceneError(draft.weakest_scene, scenes)
    return draft


def critique(  # noqa: PLR0913, PLR0917
    script: Script,
    llm: LLMProvider,
    pass_score: int,
    instructions: str = "",
    max_attempts: int = MAX_ATTEMPTS,
) -> Critique:
    schema = CritiqueDraft.model_json_schema()
    system = system_prompt(instructions)
    script_prompt = script_text(script)
    prompt = script_prompt
    error = ""
    for _ in range(max_attempts):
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
    raise CritiqueRejectedError(max_attempts, error)


def run_agent(  # noqa: PLR0913, PLR0917
    script_folder: Path,
    folder: Path,
    llm: LLMProvider,
    role: Role,
    pass_score: int,
    instructions: str = "",
) -> Path:
    if role != "critic":
        raise UnknownAgentRoleError(role)
    answer = critique(read_script(script_folder), llm, pass_score, instructions)
    return write_answer(answer, folder)
