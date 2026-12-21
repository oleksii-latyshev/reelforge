from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.steps.domain.problems import problems_summary
from reelforge.modules.steps.domain.script import (
    MAX_ATTEMPTS,
    Feedback,
    Scene,
    Script,
    ScriptDraft,
    request,
    system_prompt,
)
from reelforge.modules.steps.errors import ScriptRejectedError
from reelforge.modules.steps.infra.documents import write_script
from reelforge.providers.llm import LLMProvider


def generate_script(  # noqa: PLR0913, PLR0917
    topic: str,
    llm: LLMProvider,
    max_attempts: int = MAX_ATTEMPTS,
    instructions: str = "",
    feedback: Feedback | None = None,
) -> Script:
    schema = ScriptDraft.model_json_schema()
    system = system_prompt(instructions)
    prompt = request(topic, feedback)
    error = ""
    for _ in range(max_attempts):
        answer = llm.generate_json(system, prompt, schema)
        try:
            draft = ScriptDraft.model_validate_json(answer)
        except ValidationError as invalid:
            error = problems_summary(invalid)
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
    raise ScriptRejectedError(max_attempts, error)


def run_script(  # noqa: PLR0913, PLR0917
    topic: str,
    folder: Path,
    llm: LLMProvider,
    instructions: str = "",
    feedback: Feedback | None = None,
) -> Path:
    script = generate_script(topic, llm, instructions=instructions, feedback=feedback)
    return write_script(script, folder)
