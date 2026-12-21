"""Kokoro 82M through mlx-audio, the local `VoiceProvider`. Apple Silicon only."""

import gc
from typing import Any

from reelforge.providers.voice import Speech

# The model, voice and speed measured in docs/engineering/benchmarks.md; the script step's
# WORDS_PER_SECOND assumes this pace.
DEFAULT_MODEL = "mlx-community/Kokoro-82M-bf16"
DEFAULT_VOICE = "af_heart"
AMERICAN_ENGLISH = "a"


class KokoroProvider:
    def __init__(self, model: str = DEFAULT_MODEL, voice: str = DEFAULT_VOICE) -> None:
        self.model = model
        self.voice = voice
        self._tts: Any = None

    def speak(self, text: str) -> Speech:
        import mlx.core as mx
        import numpy as np

        if self._tts is None:
            from mlx_audio.tts.utils import load

            self._tts = load(self.model)
        # One call per scene: Kokoro's memory grows with the length of a single call.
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
        import mlx.core as mx

        self._tts = None
        gc.collect()
        mx.clear_cache()
