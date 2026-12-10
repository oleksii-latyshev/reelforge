"""ElevenLabs text to speech, the cloud `VoiceProvider`, used on the free monthly tier only.

API reference: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
"""

import os
import time

import httpx

from reelforge.providers.cloud.jobs import Backoff, CloudError, Sleep, request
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
TIMEOUT_SECONDS = 60.0


class ElevenLabsProvider:
    def __init__(
        self,
        voice_id: str = DEFAULT_VOICE_ID,
        model: str = DEFAULT_MODEL,
        api_key: str | None = None,
        transport: httpx.BaseTransport | None = None,
        sleep: Sleep = time.sleep,
        backoff: Backoff | None = None,
    ) -> None:
        key = api_key or os.environ.get(KEY_VARIABLE)
        if not key:
            message = f"{KEY_VARIABLE} is not set. Add it to .env (see .env.example)."
            raise CloudError(message, transient=False)
        self.voice_id = voice_id
        self.model = model
        self._key = key
        self._transport = transport
        self._sleep = sleep
        self._backoff = backoff or Backoff()
        self._client: httpx.Client | None = None

    def speak(self, text: str) -> Speech:
        """Speak `text`; transient failures are retried with backoff, then raise `CloudError`."""
        if self._client is None:
            self._client = httpx.Client(
                base_url=API_URL,
                headers={"xi-api-key": self._key},
                timeout=TIMEOUT_SECONDS,
                transport=self._transport,
            )
        response = request(
            self._client,
            "POST",
            f"/v1/text-to-speech/{self.voice_id}",
            sleep=self._sleep,
            backoff=self._backoff,
            params={"output_format": OUTPUT_FORMAT},
            json={"text": text, "model_id": self.model},
        )
        return Speech(pcm=response.content, sample_rate=SAMPLE_RATE)

    def unload(self) -> None:
        """Nothing is loaded locally; close the HTTP connections."""
        if self._client is not None:
            self._client.close()
            self._client = None
