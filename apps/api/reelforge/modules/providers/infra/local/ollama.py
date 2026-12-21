from typing import Any

import ollama

from reelforge.modules.providers.errors import (
    OllamaFailedError,
    OllamaModelMissingError,
    OllamaNotRunningError,
    OllamaUnloadError,
)

DEFAULT_MODEL = "qwen3:8b"
NOT_FOUND = 404


class OllamaProvider:
    def __init__(self, model: str = DEFAULT_MODEL, client: ollama.Client | None = None) -> None:
        self.model = model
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
                think=False,
            )
        except ollama.ResponseError as error:
            if error.status_code == NOT_FOUND:
                raise OllamaModelMissingError(self.model) from error
            raise OllamaFailedError(error.error) from error
        except ConnectionError as error:
            raise OllamaNotRunningError from error
        return response.message.content or ""

    def unload(self) -> None:
        try:
            self._client.generate(model=self.model, keep_alive=0)
        except ConnectionError:
            return
        except ollama.ResponseError as error:
            if error.status_code != NOT_FOUND:
                raise OllamaUnloadError(self.model, error.error) from error
