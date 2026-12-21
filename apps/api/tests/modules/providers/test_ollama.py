import json

import httpx
import ollama
import pytest

from reelforge.modules.providers.errors import LLMError
from reelforge.modules.providers.infra.local.ollama import OllamaProvider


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
