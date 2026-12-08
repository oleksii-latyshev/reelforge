"""mflux, the local `ImageProvider`: FLUX.1 schnell, 4-bit, in this process on Apple Silicon.

mflux and MLX are imported only when a model loads, so this module imports on any platform; they
come with the `local` extra (`uv sync --all-packages --extra local`).
"""

import gc
import io
from collections.abc import Iterator, Sequence
from typing import Any

from reelforge.providers.image import ImageError, ImageRequest

# Pre-quantised 4-bit weights that need no Hugging Face login (docs/decisions.md, Image model).
DEFAULT_MODEL = "mflux-community/flux-1-schnell-mflux-q4"
STEPS = 4  # schnell is distilled for 4 steps


class MfluxProvider:
    def __init__(self, model: str = DEFAULT_MODEL) -> None:
        self.model = model
        self._flux: Any = None

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        # The low-RAM settings free the text encoders after the first prompt, so every call starts
        # from a freshly loaded model and encodes all its prompts before drawing.
        self.unload()
        self._load()
        for request in requests:
            self._encode(request.prompt)
        for request in requests:
            # Read through self, not a local, so unload() frees the model even while this
            # generator is suspended.
            image = self._flux.generate_image(
                seed=request.seed,
                prompt=request.prompt,
                num_inference_steps=STEPS,
                width=width,
                height=height,
            )
            buffer = io.BytesIO()
            image.image.save(buffer, format="PNG")
            yield buffer.getvalue()

    def unload(self) -> None:
        if self._flux is None:
            return
        import mlx.core as mx

        self._flux = None
        gc.collect()
        mx.clear_cache()

    def _load(self) -> None:
        try:
            import mlx.core as mx
            from mflux.callbacks.instances.memory_saver import MemorySaver
            from mflux.models.common.config.model_config import ModelConfig
            from mflux.models.flux.variants.txt2img.flux import Flux1
        except ImportError as error:
            raise ImageError(
                "mflux is not installed. Run `uv sync --all-packages --extra local` on a Mac with "
                "Apple Silicon."
            ) from error
        try:
            # A Hugging Face repo (downloaded on first use) or a folder saved by `mflux-save`.
            flux = Flux1(model_config=ModelConfig.schnell(), model_path=self.model)
        except OSError as error:
            raise ImageError(f"Could not load {self.model}: {error}") from error
        mx.eval(flux.parameters())  # the weights load lazily otherwise
        # mflux's --low-ram settings, keeping the transformer for the next image: drop the text
        # encoders before the first image, cap MLX's buffer cache at 1 GB, tile the VAE. Without
        # them the peak is 16.2 GB instead of 10.6 GB (docs/engineering/benchmarks.md).
        flux.callbacks.register(MemorySaver(model=flux, keep_transformer=True))
        self._flux = flux

    def _encode(self, prompt: str) -> None:
        """Put the prompt's embeddings in Flux1's prompt cache, where generate_image reads them."""
        import mlx.core as mx
        from mflux.models.flux.model.flux_text_encoder.prompt_encoder import PromptEncoder

        flux = self._flux
        embeddings = PromptEncoder.encode_prompt(
            prompt=prompt,
            prompt_cache=flux.prompt_cache,
            t5_tokenizer=flux.tokenizers["t5"],
            clip_tokenizer=flux.tokenizers["clip"],
            t5_text_encoder=flux.t5_text_encoder,
            clip_text_encoder=flux.clip_text_encoder,
        )
        # Evaluate now: lazy arrays would keep the text encoders alive after MemorySaver drops them.
        mx.eval(*embeddings)
