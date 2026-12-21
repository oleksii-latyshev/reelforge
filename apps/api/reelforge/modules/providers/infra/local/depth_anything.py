import gc
import io
from typing import Any

DEFAULT_MODEL = "depth-anything/Depth-Anything-V2-Small-hf"


class DepthAnythingProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._estimator: Any = None

    def estimate(self, image: bytes) -> bytes:
        from PIL import Image  # noqa: PLC0415

        if self._estimator is None:
            from transformers import pipeline  # noqa: PLC0415

            self._estimator = pipeline("depth-estimation", model=self.model, device="mps")
        result = self._estimator(Image.open(io.BytesIO(image)).convert("RGB"))
        output = io.BytesIO()
        result["depth"].save(output, format="PNG")
        return output.getvalue()

    def unload(self) -> None:
        if self._estimator is None:
            return
        import torch  # noqa: PLC0415

        self._estimator = None
        gc.collect()
        torch.mps.empty_cache()
