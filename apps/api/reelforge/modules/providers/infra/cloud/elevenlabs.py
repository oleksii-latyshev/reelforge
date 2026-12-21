from dataclasses import dataclass

import httpx

from reelforge.core import ELEVENLABS_KEY
from reelforge.modules.providers.domain.media import Speech
from reelforge.modules.providers.errors import CloudError
from reelforge.modules.providers.infra.cloud.polling import Call, Retries, request

API_URL = "https://api.elevenlabs.io"
DEFAULT_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb"
DEFAULT_MODEL = "eleven_flash_v2_5"
SAMPLE_RATE = 24000
OUTPUT_FORMAT = f"pcm_{SAMPLE_RATE}"
TIMEOUT_SECONDS = 60.0


@dataclass(frozen=True)
class Voice:
    voice_id: str = DEFAULT_VOICE_ID
    model: str = DEFAULT_MODEL


class ElevenLabsProvider:
    def __init__(
        self,
        api_key: str | None,
        voice: Voice | None = None,
        retries: Retries | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        if not api_key:
            message = f"{ELEVENLABS_KEY} is not set. Add it to .env (see .env.example)."
            raise CloudError(message, transient=False)
        chosen = voice or Voice()
        self.voice_id = chosen.voice_id
        self.model = chosen.model
        self._key = api_key
        self._transport = transport
        self._retries = retries or Retries()
        self._client: httpx.Client | None = None

    def speak(self, text: str) -> Speech:
        if self._client is None:
            self._client = httpx.Client(
                base_url=API_URL,
                headers={"xi-api-key": self._key},
                timeout=TIMEOUT_SECONDS,
                transport=self._transport,
            )
        call = Call(
            "POST",
            f"/v1/text-to-speech/{self.voice_id}",
            params={"output_format": OUTPUT_FORMAT},
            json={"text": text, "model_id": self.model},
        )
        response = request(self._client, call, self._retries)
        return Speech(pcm=response.content, sample_rate=SAMPLE_RATE)

    def unload(self) -> None:
        if self._client is not None:
            self._client.close()
            self._client = None
