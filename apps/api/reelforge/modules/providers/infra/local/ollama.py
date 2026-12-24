import math
from collections.abc import Sequence
from typing import Any, cast

import ollama

from reelforge.modules.providers.errors import (
    OllamaAnswerError,
    OllamaFailedError,
    OllamaModelMissingError,
    OllamaNotRunningError,
    OllamaUnloadError,
)

DEFAULT_MODEL = "qwen3:8b"
VISION_MODEL = "qwen3-vl:8b-instruct-q4_K_M"
VISION_CONTEXT = 4096
MOST_LIKELY = 20
NOT_FOUND = 404


class OllamaModel:
    def __init__(self, model: str, client: ollama.Client | None = None) -> None:
        self.model = model
        self._client = client or ollama.Client()

    def _chat(self, messages: list[dict[str, Any]], **settings: object) -> ollama.ChatResponse:
        try:
            response: ollama.ChatResponse = self._client.chat(
                model=self.model, messages=messages, **cast("dict[str, Any]", settings)
            )
        except ollama.ResponseError as error:
            if error.status_code == NOT_FOUND:
                raise OllamaModelMissingError(self.model) from error
            raise OllamaFailedError(error.error) from error
        except ConnectionError as error:
            raise OllamaNotRunningError from error
        return response

    def unload(self) -> None:
        try:
            self._client.generate(model=self.model, keep_alive=0)
        except ConnectionError:
            return
        except ollama.ResponseError as error:
            if error.status_code != NOT_FOUND:
                raise OllamaUnloadError(self.model, error.error) from error


class OllamaProvider(OllamaModel):
    def __init__(self, model: str = DEFAULT_MODEL, client: ollama.Client | None = None) -> None:
        super().__init__(model, client)

    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        messages = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
        return self._chat(messages, format=schema, think=False).message.content or ""


class OllamaVisionProvider(OllamaModel):
    def __init__(self, model: str = VISION_MODEL, client: ollama.Client | None = None) -> None:
        super().__init__(model, client)

    def chance_of_yes(self, question: str, images: Sequence[bytes]) -> float:
        response = self._chat(
            [{"role": "user", "content": question, "images": list(images)}],
            logprobs=True,
            top_logprobs=MOST_LIKELY,
            options={"temperature": 0, "num_predict": 1, "num_ctx": VISION_CONTEXT},
        )
        chances = {"yes": 0.0, "no": 0.0}
        for first in (response.logprobs or [])[:1]:
            for token in first.top_logprobs or []:
                word = token.token.strip().lower()
                if word in chances:
                    chances[word] += math.exp(token.logprob)
        total = sum(chances.values())
        if total == 0:
            raise OllamaAnswerError(self.model, response.message.content or "")
        return chances["yes"] / total
