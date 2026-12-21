import gc
from pathlib import Path
from typing import Any

from reelforge.modules.providers.domain.media import Word

DEFAULT_MODEL = "mlx-community/whisper-large-v3-turbo"


class WhisperProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._loaded = False

    def transcribe(self, audio: Path) -> list[Word]:
        from mlx_whisper.transcribe import transcribe  # noqa: PLC0415

        self._loaded = True
        result = transcribe(
            str(audio), path_or_hf_repo=self.model, word_timestamps=True, language="en"
        )
        return words(result)

    def unload(self) -> None:
        if not self._loaded:
            return
        import mlx.core as mx  # noqa: PLC0415
        from mlx_whisper.transcribe import ModelHolder  # noqa: PLC0415

        ModelHolder.model = None
        ModelHolder.model_path = None
        self._loaded = False
        gc.collect()
        mx.clear_cache()


def words(result: dict[str, Any]) -> list[Word]:
    return [
        Word(text=word["word"].strip(), start=word["start"], end=word["end"])
        for segment in result["segments"]
        for word in segment.get("words", [])
        if word["word"].strip()
    ]
