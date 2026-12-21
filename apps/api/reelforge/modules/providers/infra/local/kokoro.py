import gc
from typing import Any

from reelforge.modules.providers.domain.media import Speech

DEFAULT_MODEL = "mlx-community/Kokoro-82M-bf16"
DEFAULT_VOICE = "af_heart"
AMERICAN_ENGLISH = "a"


class KokoroProvider:
    def __init__(self, model: str = DEFAULT_MODEL, voice: str = DEFAULT_VOICE) -> None:
        self.model = model
        self.voice = voice
        self._tts: Any = None

    def speak(self, text: str) -> Speech:
        import mlx.core as mx  # noqa: PLC0415
        import numpy as np  # noqa: PLC0415

        if self._tts is None:
            from mlx_audio.tts.utils import load  # noqa: PLC0415

            self._tts = load(self.model)
        chunks = [
            result.audio
            for result in self._tts.generate(
                text=text, voice=self.voice, speed=1.0, lang_code=AMERICAN_ENGLISH
            )
        ]
        audio = np.array(mx.concatenate(chunks, axis=0), dtype=np.float32)
        pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2").tobytes()
        return Speech(pcm=pcm, sample_rate=int(self._tts.sample_rate))

    def unload(self) -> None:
        if self._tts is None:
            return
        import mlx.core as mx  # noqa: PLC0415

        self._tts = None
        gc.collect()
        mx.clear_cache()
