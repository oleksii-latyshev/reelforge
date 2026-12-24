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
ONE_WORD = {"temperature": 0, "num_predict": 1}


def conversation(system: str, prompt: str) -> list[dict[str, Any]]:
    return [{"role": "system", "content": system}, {"role": "user", "content": prompt}]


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

    def _chance_of_yes(self, messages: list[dict[str, Any]], **settings: object) -> float:
        response = self._chat(messages, logprobs=True, top_logprobs=MOST_LIKELY, **settings)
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
        return (
            self._chat(conversation(system, prompt), format=schema, think=False).message.content
            or ""
        )

    def chance_of_yes(self, system: str, question: str) -> float:
        return self._chance_of_yes(conversation(system, question), think=False, options=ONE_WORD)


class OllamaVisionProvider(OllamaModel):
    def __init__(self, model: str = VISION_MODEL, client: ollama.Client | None = None) -> None:
        super().__init__(model, client)

    def chance_of_yes(self, question: str, images: Sequence[bytes]) -> float:
        return self._chance_of_yes(
            [{"role": "user", "content": question, "images": list(images)}],
            options={**ONE_WORD, "num_ctx": VISION_CONTEXT},
        )
