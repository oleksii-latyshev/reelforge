import gc
import io
from collections.abc import Iterator, Sequence
from typing import Any

from PIL.Image import Image

from reelforge.core import GB
from reelforge.modules.providers.domain.media import ImageRequest
from reelforge.modules.providers.errors import MfluxMissingError, ModelLoadError

DEFAULT_MODEL = "mflux-community/flux-1-schnell-mflux-q4"
STEPS = 4
PEAK_OF_A_WHOLE_DECODE = 13 * GB


def png_bytes(image: Image) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def clear_memory() -> None:
    import mlx.core as mx  # noqa: PLC0415

    gc.collect()
    mx.clear_cache()


def decodes_in_tiles(peak_limit: int) -> bool:
    return peak_limit < PEAK_OF_A_WHOLE_DECODE


class MfluxProvider:
    def __init__(self, peak_limit: int, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._in_tiles = decodes_in_tiles(peak_limit)
        self._flux: Any = None

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.unload()
        self._load()
        for request in requests:
            self._encode(request.prompt)
        for request in requests:
            image = self._flux.generate_image(
                seed=request.seed,
                prompt=request.prompt,
                num_inference_steps=STEPS,
                width=width,
                height=height,
            )
            yield png_bytes(image.image)

    def unload(self) -> None:
        if self._flux is not None:
            self._flux = None
            clear_memory()

    def _load(self) -> None:
        try:
            import mlx.core as mx  # noqa: PLC0415
            from mflux.callbacks.instances.memory_saver import MemorySaver  # noqa: PLC0415
            from mflux.models.common.config.model_config import ModelConfig  # noqa: PLC0415
            from mflux.models.flux.variants.txt2img.flux import Flux1  # noqa: PLC0415
        except ImportError as error:
            raise MfluxMissingError from error
        try:
            flux = Flux1(model_config=ModelConfig.schnell(), model_path=self.model)
        except OSError as error:
            raise ModelLoadError(self.model, error) from error
        mx.eval(flux.parameters())
        flux.callbacks.register(MemorySaver(model=flux, keep_transformer=True))
        if not self._in_tiles:
            flux.tiling_config = None
        self._flux = flux

    def _encode(self, prompt: str) -> None:
        import mlx.core as mx  # noqa: PLC0415
        from mflux.models.flux.model.flux_text_encoder.prompt_encoder import PromptEncoder  # noqa: PLC0415

        flux = self._flux
        embeddings = PromptEncoder.encode_prompt(
            prompt=prompt,
            prompt_cache=flux.prompt_cache,
            t5_tokenizer=flux.tokenizers["t5"],
            clip_tokenizer=flux.tokenizers["clip"],
            t5_text_encoder=flux.t5_text_encoder,
            clip_text_encoder=flux.clip_text_encoder,
        )
        mx.eval(*embeddings)
