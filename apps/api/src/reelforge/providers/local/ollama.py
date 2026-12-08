"""Ollama, the local `LLMProvider`. Talks to the Ollama server over HTTP."""

from typing import Any

import ollama

from reelforge.providers.llm import LLMError

# Until the stage 1 benchmark picks the script LLM (docs/open-questions.md, question 3).
DEFAULT_MODEL = "qwen3:8b"


class OllamaProvider:
    def __init__(self, model: str = DEFAULT_MODEL, client: ollama.Client | None = None) -> None:
        self.model = model
        # The client reads OLLAMA_HOST and defaults to http://127.0.0.1:11434.
        self._client = client or ollama.Client()

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        try:
            response = self._client.chat(
                model=self.model,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": prompt},
                ],
                format=schema,
                # Qwen3 otherwise thinks for 500–2000 tokens before answering (40–150 s on the
                # M1 Pro); Gemma 3 accepts the flag too.
                think=False,
            )
        except ollama.ResponseError as error:
            if error.status_code == 404:
                message = f"Ollama has no model {self.model}. Run `ollama pull {self.model}`."
                raise LLMError(message) from error
            raise LLMError(f"Ollama failed: {error.error}") from error
        except ConnectionError as error:
            raise LLMError("Ollama is not running. Start it with `ollama serve`.") from error
        return response.message.content or ""

    def unload(self) -> None:
        try:
            self._client.generate(model=self.model, keep_alive=0)
        except ConnectionError:
            return  # No server, so nothing is loaded.
        except ollama.ResponseError as error:
            if error.status_code != 404:  # 404: the model is not pulled, so it is not loaded.
                raise LLMError(f"Ollama could not unload {self.model}: {error.error}") from error
