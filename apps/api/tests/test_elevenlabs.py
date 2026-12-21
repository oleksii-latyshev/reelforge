import json
import wave
from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.modules.steps.infra.files import write_wav
from reelforge.providers.cloud.elevenlabs import ElevenLabsProvider
from reelforge.providers.cloud.jobs import Backoff, CloudError

FIXTURES = Path(__file__).parent / "fixtures" / "elevenlabs"
# A tenth of a second of 16-bit silence at 24 kHz, standing in for the audio bytes.
PCM = b"\x00\x00" * 2400


def fixture(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / name).read_text())
    return data


def replay(*responses: httpx.Response) -> tuple[list[httpx.Request], httpx.MockTransport]:
    """A transport that answers with `responses` in order and records each request."""
    requests: list[httpx.Request] = []
    queue = list(responses)

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return queue.pop(0)

    return requests, httpx.MockTransport(handle)


def recorded(name: str) -> httpx.Response:
    data = fixture(name)
    return httpx.Response(data["status"], json=data["body"])


def provider(
    transport: httpx.MockTransport, sleeps: list[float] | None = None
) -> ElevenLabsProvider:
    return ElevenLabsProvider(
        api_key="test-key",
        transport=transport,
        sleep=(sleeps if sleeps is not None else []).append,
        backoff=Backoff(initial=1.0, factor=2.0, attempts=3),
    )


def test_speak_sends_the_documented_request_and_returns_24_khz_pcm() -> None:
    requests, transport = replay(httpx.Response(200, content=PCM))
    example = fixture("convert-request.json")

    speech = provider(transport).speak("Octopuses have three hearts.")

    request = requests[0]
    assert request.method == example["method"]
    assert request.url.path == httpx.URL(example["url"]).path
    assert request.url.params["output_format"] == "pcm_24000"
    assert request.headers["xi-api-key"] == "test-key"
    body = json.loads(request.content)
    assert body.keys() == example["body"].keys()
    assert body["text"] == "Octopuses have three hearts."
    assert speech.pcm == PCM
    assert speech.sample_rate == 24000


def test_speech_becomes_a_wav_the_motion_step_can_read(tmp_path: Path) -> None:
    _, transport = replay(httpx.Response(200, content=PCM))

    path = write_wav(provider(transport).speak("Hello."), tmp_path / "scene-01.wav")

    with wave.open(str(path)) as audio:
        assert audio.getnchannels() == 1
        assert audio.getsampwidth() == 2
        assert audio.getnframes() / audio.getframerate() == pytest.approx(0.1)


def test_invalid_key_is_permanent_with_the_providers_message() -> None:
    requests, transport = replay(recorded("invalid-api-key.json"))

    with pytest.raises(CloudError, match="401 from .*: Invalid API key") as error:
        provider(transport).speak("Hello.")
    assert not error.value.transient
    assert len(requests) == 1


def test_validation_error_is_permanent() -> None:
    _, transport = replay(recorded("validation-error.json"))

    with pytest.raises(CloudError, match="422 from .*: Field required") as error:
        provider(transport).speak("Hello.")
    assert not error.value.transient


def test_rate_limit_is_retried_with_backoff() -> None:
    requests, transport = replay(
        httpx.Response(429, text="Too Many Requests"),
        httpx.Response(503, text="Service Unavailable"),
        httpx.Response(200, content=PCM),
    )
    sleeps: list[float] = []

    speech = provider(transport, sleeps).speak("Hello.")

    assert speech.pcm == PCM
    assert len(requests) == 3
    assert sleeps == [1.0, 2.0]


def test_transient_failure_gives_up_after_three_attempts() -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    sleeps: list[float] = []
    voice = provider(httpx.MockTransport(handle), sleeps)

    with pytest.raises(CloudError, match="connection refused") as error:
        voice.speak("Hello.")
    assert error.value.transient
    assert sleeps == [1.0, 2.0]


def test_missing_key_fails_before_any_request(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)

    with pytest.raises(CloudError, match="ELEVENLABS_API_KEY is not set"):
        ElevenLabsProvider()


def test_unload_closes_the_client_and_speak_reopens_it() -> None:
    requests, transport = replay(httpx.Response(200, content=PCM), httpx.Response(200, content=PCM))
    voice = provider(transport)

    voice.speak("One.")
    voice.unload()
    voice.speak("Two.")

    assert len(requests) == 2
