import json
import math

import httpx
import ollama
import pytest

from reelforge.modules.providers.errors import LLMError
from reelforge.modules.providers.infra.local.ollama import OllamaProvider, OllamaVisionProvider


def test_chat_sends_the_schema_and_returns_the_content() -> None:
    requests: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        message = {"role": "assistant", "content": '{"ok": true}'}
        return httpx.Response(200, json={"model": "qwen3:8b", "message": message})

    llm = OllamaProvider("qwen3:8b", ollama.Client(transport=httpx.MockTransport(handle)))

    answer = llm.generate_json("system", "prompt", {"type": "object"})

    body = json.loads(requests[0].content)
    assert requests[0].url.path == "/api/chat"
    assert body["format"] == {"type": "object"}
    assert body["stream"] is False
    assert body["think"] is False
    assert answer == '{"ok": true}'


def test_unload_sets_keep_alive_to_zero() -> None:
    requests: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json={"model": "qwen3:8b", "response": "", "done": True})

    OllamaProvider("qwen3:8b", ollama.Client(transport=httpx.MockTransport(handle))).unload()

    body = json.loads(requests[0].content)
    assert requests[0].url.path == "/api/generate"
    assert body["model"] == "qwen3:8b"
    assert body["keep_alive"] == 0


def test_missing_model_says_how_to_pull_it() -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": "model 'qwen3:8b' not found"})

    llm = OllamaProvider("qwen3:8b", ollama.Client(transport=httpx.MockTransport(handle)))

    with pytest.raises(LLMError, match="ollama pull qwen3:8b"):
        llm.generate_json("system", "prompt", {})


def vision(first_token: list[dict[str, object]], requests: list[httpx.Request]) -> float:
    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        token = {"token": "No", "logprob": -0.1, "top_logprobs": first_token}
        message = {"role": "assistant", "content": "No"}
        return httpx.Response(200, json={"message": message, "logprobs": [token]})

    client = ollama.Client(transport=httpx.MockTransport(handle))
    return OllamaVisionProvider("qwen3-vl", client).chance_of_yes("Is it?", [b"png"])


def test_a_yes_or_no_answer_becomes_a_chance() -> None:
    requests: list[httpx.Request] = []
    likely = [
        {"token": "No", "logprob": math.log(0.6)},
        {"token": " yes", "logprob": math.log(0.1)},
        {"token": "Yes", "logprob": math.log(0.1)},
        {"token": "Maybe", "logprob": math.log(0.2)},
    ]

    assert vision(likely, requests) == pytest.approx(0.25)

    body = json.loads(requests[0].content)
    assert body["messages"][0]["images"] == ["cG5n"]
    assert (body["logprobs"], body["options"]["num_predict"]) == (True, 1)


def test_an_answer_that_is_neither_yes_nor_no_is_refused() -> None:
    with pytest.raises(LLMError, match="asked for yes or no"):
        vision([{"token": "Maybe", "logprob": -0.1}], [])


def test_a_text_question_is_asked_without_thinking() -> None:
    requests: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        token = {"token": "Yes", "logprob": 0.0, "top_logprobs": [{"token": "Yes", "logprob": 0.0}]}
        message = {"role": "assistant", "content": "Yes"}
        return httpx.Response(200, json={"message": message, "logprobs": [token]})

    llm = OllamaProvider("qwen3:8b", ollama.Client(transport=httpx.MockTransport(handle)))

    assert llm.chance_of_yes("Be strict.", "Is it?") == 1

    body = json.loads(requests[0].content)
    assert [message["content"] for message in body["messages"]] == ["Be strict.", "Is it?"]
    assert body["think"] is False
    assert body["options"] == {"temperature": 0, "num_predict": 1}
