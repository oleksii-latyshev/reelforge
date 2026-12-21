import os
import time

import httpx

from reelforge.modules.providers.domain.media import Speech
from reelforge.modules.providers.errors import CloudError
from reelforge.modules.providers.infra.cloud.polling import Backoff, Sleep, request

API_URL = "https://api.elevenlabs.io"
KEY_VARIABLE = "ELEVENLABS_API_KEY"
DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
DEFAULT_MODEL = "eleven_flash_v2_5"
SAMPLE_RATE = 24000
OUTPUT_FORMAT = f"pcm_{SAMPLE_RATE}"
TIMEOUT_SECONDS = 60.0


class ElevenLabsProvider:
    def __init__(  # noqa: PLR0913, PLR0917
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
        if self._client is not None:
            self._client.close()
            self._client = None
