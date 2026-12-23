from collections.abc import Iterator, Sequence
from typing import Any

from reelforge.modules.providers.domain.media import ImageRequest
from reelforge.modules.providers.errors import MfluxMissingError, ModelLoadError
from reelforge.modules.providers.infra.local.mflux import clear_memory, png_bytes

DEFAULT_MODEL = "Runpod/FLUX.2-klein-4B-mflux-4bit"
STEPS = 4
FROM_REFERENCE = (
    "The same character as in the reference image, in a new pose, from a new camera angle, "
    "in a new place. "
)


def subject(request: ImageRequest) -> dict[str, Any]:
    if request.reference is None:
        return {"prompt": request.prompt}
    return {"prompt": FROM_REFERENCE + request.prompt, "image_paths": [request.reference]}


class Flux2KleinProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._flux: Any = None

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.unload()
        from_reference = any(request.reference for request in requests)
        self._load(from_reference=from_reference, images=len(requests))
        for request in requests:
            image = self._flux.generate_image(
                seed=request.seed,
                num_inference_steps=STEPS,
                width=width,
                height=height,
                **subject(request),
            )
            yield png_bytes(image.image)

    def unload(self) -> None:
        if self._flux is not None:
            self._flux = None
            clear_memory()

    def _load(self, *, from_reference: bool, images: int) -> None:
        try:
            import mlx.core as mx  # noqa: PLC0415
            from mflux.callbacks.instances.memory_saver import MemorySaver  # noqa: PLC0415
            from mflux.models.flux2.variants import Flux2Klein, Flux2KleinEdit  # noqa: PLC0415
        except ImportError as error:
            raise MfluxMissingError from error
        variant = Flux2KleinEdit if from_reference else Flux2Klein
        try:
            flux = variant(model_path=self.model, compute_precision=mx.float16)
        except OSError as error:
            raise ModelLoadError(self.model, error) from error
        mx.eval(flux.parameters())
        flux.callbacks.register(MemorySaver(model=flux, keep_transformer=True, num_seeds=images))
        self._flux = flux
