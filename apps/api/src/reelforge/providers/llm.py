"""Interface the `script` step uses to talk to a language model."""

from typing import Any, Protocol


class LLMError(Exception):
    """The model could not be called at all (not running, not pulled, server error)."""


class LLMProvider(Protocol):
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        """Return the model's answer, constrained to `schema`, as raw JSON text."""
        ...

    def unload(self) -> None:
        """Release the model from memory. Called once a step is finished, also on failure."""
        ...
