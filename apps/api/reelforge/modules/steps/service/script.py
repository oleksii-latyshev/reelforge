from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.providers import LLMProvider
from reelforge.modules.steps.domain.problems import problems_summary
from reelforge.modules.steps.domain.requests import ScriptRequest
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


def generate_script(
    topic: str, llm: LLMProvider, instructions: str = "", feedback: Feedback | None = None
) -> Script:
    schema = ScriptDraft.model_json_schema()
    system = system_prompt(instructions)
    prompt = request(topic, feedback)
    error = ""
    for _ in range(MAX_ATTEMPTS):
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
    raise ScriptRejectedError(MAX_ATTEMPTS, error)


def run_script(request: ScriptRequest) -> Path:
    script = generate_script(request.topic, request.llm, request.instructions, request.feedback)
    return write_script(script, request.folder)
