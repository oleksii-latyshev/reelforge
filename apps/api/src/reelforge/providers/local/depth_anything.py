"""Depth Anything V2 Small through transformers on PyTorch MPS, the local `DepthProvider`.

torch, transformers and Pillow are imported only when the model loads, so this module imports on
any platform; they come with the `local` extra (`uv sync --all-packages --extra local`).
"""

import gc
import io
from typing import Any

# The checkpoint measured in docs/engineering/benchmarks.md; Apache-2.0, unlike Base and Large.
DEFAULT_MODEL = "depth-anything/Depth-Anything-V2-Small-hf"


class DepthAnythingProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._estimator: Any = None

    def estimate(self, image: bytes) -> bytes:
        from PIL import Image

        if self._estimator is None:
            from transformers import pipeline

            self._estimator = pipeline("depth-estimation", model=self.model, device="mps")
        # The pipeline resizes the map back to the input size and stretches it to 0–255.
        result = self._estimator(Image.open(io.BytesIO(image)).convert("RGB"))
        output = io.BytesIO()
        result["depth"].save(output, format="PNG")
        return output.getvalue()

    def unload(self) -> None:
        if self._estimator is None:
            return
        import torch

        self._estimator = None
        gc.collect()
        torch.mps.empty_cache()
