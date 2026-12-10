"""ElevenLabs text to speech, the cloud `VoiceProvider`, used on the free monthly tier only.

API reference: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
"""

import os
import time
from collections.abc import Callable
from typing import Any

import httpx

from reelforge.providers.cloud.errors import PermanentError, TransientError, is_transient_status
from reelforge.providers.voice import Speech

API_URL = "https://api.elevenlabs.io"
KEY_VARIABLE = "ELEVENLABS_API_KEY"
# The voice in the API reference's example request; a premade voice, so every tier has it.
DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
# Flash costs half a credit per character, so the free tier's credits speak twice as much.
DEFAULT_MODEL = "eleven_flash_v2_5"
# Raw PCM at 24 kHz, the rate Kokoro uses. 44.1 kHz PCM needs the paid Pro tier.
SAMPLE_RATE = 24000
OUTPUT_FORMAT = f"pcm_{SAMPLE_RATE}"
ATTEMPTS = 3
TIMEOUT_SECONDS = 60.0


class ElevenLabsProvider:
    def __init__(
        self,
        voice_id: str = DEFAULT_VOICE_ID,
        model: str = DEFAULT_MODEL,
        api_key: str | None = None,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        key = api_key or os.environ.get(KEY_VARIABLE)
        if not key:
            raise PermanentError(f"{KEY_VARIABLE} is not set. Add it to .env (see .env.example).")
        self.voice_id = voice_id
        self.model = model
        self._key = key
        self._transport = transport
        self._sleep = sleep
        self._client: httpx.Client | None = None

    def speak(self, text: str) -> Speech:
        """Speak `text`, retrying transient failures with backoff (1 s, then 2 s)."""
        attempt = 1
        while True:
            try:
                return Speech(pcm=self._request(text), sample_rate=SAMPLE_RATE)
            except TransientError:
                if attempt == ATTEMPTS:
                    raise
                self._sleep(2.0 ** (attempt - 1))
                attempt += 1

    def unload(self) -> None:
        """Nothing is loaded locally; close the HTTP connections."""
        if self._client is not None:
            self._client.close()
            self._client = None

    def _request(self, text: str) -> bytes:
        if self._client is None:
            self._client = httpx.Client(
                base_url=API_URL,
                headers={"xi-api-key": self._key},
                timeout=TIMEOUT_SECONDS,
                transport=self._transport,
            )
        try:
            response = self._client.post(
                f"/v1/text-to-speech/{self.voice_id}",
                params={"output_format": OUTPUT_FORMAT},
                json={"text": text, "model_id": self.model},
            )
        except httpx.TransportError as error:
            raise TransientError(f"ElevenLabs is unreachable: {error}") from error
        if response.is_success:
            return response.content
        message = f"ElevenLabs failed with {response.status_code}: {_detail(response)}"
        if is_transient_status(response.status_code):
            raise TransientError(message)
        raise PermanentError(message)


def _detail(response: httpx.Response) -> str:
    """The provider's message: `detail.message`, the validation messages, or the raw text."""
    try:
        detail: Any = response.json()["detail"]
    except (ValueError, KeyError, TypeError):
        return response.text or response.reason_phrase
    if isinstance(detail, dict):
        return str(detail.get("message") or detail.get("status") or detail)
    if isinstance(detail, list):
        return "; ".join(
            str(item.get("msg", item)) if isinstance(item, dict) else str(item) for item in detail
        )
    return str(detail)
