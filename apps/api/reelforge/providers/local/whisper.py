"""Whisper large-v3-turbo through mlx-whisper, the local `TranscribeProvider`. Apple Silicon only.

mlx-whisper reads audio with the `ffmpeg` command, which the pipeline needs anyway.
"""

import gc
from pathlib import Path
from typing import Any

from reelforge.providers.transcribe import Word

# The model measured in docs/engineering/benchmarks.md.
DEFAULT_MODEL = "mlx-community/whisper-large-v3-turbo"


class WhisperProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._loaded = False

    def transcribe(self, audio: Path) -> list[Word]:
        from mlx_whisper.transcribe import transcribe

        # transcribe() loads the model once and keeps it in ModelHolder until unload().
        self._loaded = True
        result = transcribe(
            str(audio), path_or_hf_repo=self.model, word_timestamps=True, language="en"
        )
        return words(result)

    def unload(self) -> None:
        if not self._loaded:
            return
        import mlx.core as mx
        from mlx_whisper.transcribe import ModelHolder

        ModelHolder.model = None
        ModelHolder.model_path = None
        self._loaded = False
        gc.collect()
        mx.clear_cache()


def words(result: dict[str, Any]) -> list[Word]:
    """Flatten mlx-whisper's segments into words, without the leading space Whisper adds."""
    return [
        Word(text=word["word"].strip(), start=word["start"], end=word["end"])
        for segment in result["segments"]
        for word in segment.get("words", [])
        if word["word"].strip()
    ]
