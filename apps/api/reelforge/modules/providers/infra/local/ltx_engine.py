import os
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from reelforge.modules.providers.errors import LtxLoadError, LtxMissingError
from reelforge.modules.providers.infra.local.mflux import clear_memory

MODEL = "dgrauet/ltx-2.3-mlx-q4"
MODEL_FILES = [
    "*.json",
    "connector.safetensors",
    "transformer-distilled-1.1.safetensors",
    "spatial_upscaler_x2_v1_1.safetensors",
    "vae_encoder.safetensors",
    "vae_decoder.safetensors",
]
TEXT_ENCODER = "mlx-community/gemma-3-12b-it-4bit"
PROMPT_TOKENS = 1024
SEED = 2026
LOW_MEMORY = {"LTX2_COMPUTE_DTYPE": "float16", "LTX2_VAE_DECODE_BUDGET_GB": "4"}


@dataclass(frozen=True)
class Shot:
    prompt: str
    image: Path
    width: int
    height: int
    frames: int
    fps: int
    output: Path


class EncodedPrompts:
    def __init__(self, embeddings: Mapping[str, Any]) -> None:
        self.embeddings = embeddings

    def load(self) -> None:
        pass

    def encode(self, prompt: str) -> Any:  # noqa: ANN401
        return self.embeddings[prompt]

    def free(self) -> None:
        pass


@contextmanager
def low_memory() -> Iterator[None]:
    import mlx.core as mx  # noqa: PLC0415

    environment = {name: os.environ.get(name) for name in LOW_MEMORY}
    os.environ.update(LOW_MEMORY)
    cache_limit = mx.set_cache_limit(0)
    try:
        yield
    finally:
        mx.set_cache_limit(cache_limit)
        for name, value in environment.items():
            if value is None:
                del os.environ[name]
            else:
                os.environ[name] = value
        clear_memory()


def downloaded(repository: str, files: list[str] | None = None) -> Path:
    from huggingface_hub import snapshot_download  # noqa: PLC0415

    try:
        return Path(snapshot_download(repository, allow_patterns=files))
    except OSError as error:
        raise LtxLoadError(repository, error) from error


class LtxEngine:
    def __init__(self) -> None:
        self.embeddings: dict[str, Any] = {}

    def encode(self, prompts: list[str]) -> None:
        try:
            import ltx_pipelines_mlx  # noqa: F401, PLC0415
        except ImportError as error:
            raise LtxMissingError from error
        with low_memory():
            states = hidden_states(prompts)
            clear_memory()
            self.embeddings = connected(states)

    def animate(self, shot: Shot) -> None:
        from ltx_pipelines_mlx.distilled import DistilledPipeline  # noqa: PLC0415

        with low_memory():
            pipeline = DistilledPipeline(
                str(downloaded(MODEL, MODEL_FILES)), low_ram_streaming=True
            )
            pipeline.verbose = False
            pipeline.generate_audio = False
            pipeline.prompt_encoder = EncodedPrompts(self.embeddings)
            pipeline.generate_and_save(
                shot.prompt,
                str(shot.output),
                shot.height,
                shot.width,
                shot.frames,
                frame_rate=float(shot.fps),
                seed=SEED,
                image=str(shot.image),
            )
            del pipeline

    def unload(self) -> None:
        self.embeddings = {}


def hidden_states(prompts: list[str]) -> dict[str, Any]:
    import mlx.core as mx  # noqa: PLC0415
    from ltx_core_mlx.text_encoders.gemma.encoders.base_encoder import (  # noqa: PLC0415
        GemmaLanguageModel,
    )

    gemma = GemmaLanguageModel()
    gemma.load(str(downloaded(TEXT_ENCODER)))
    states = {}
    for prompt in prompts:
        states[prompt] = gemma.encode_all_layers(prompt, max_length=PROMPT_TOKENS)
        mx.eval(states[prompt])
    return states


def connected(states: Mapping[str, Any]) -> dict[str, Any]:
    import mlx.core as mx  # noqa: PLC0415
    from ltx_core_mlx.model.transformer.model import LTXModelConfig  # noqa: PLC0415
    from ltx_core_mlx.text_encoders.gemma.feature_extractor import (  # noqa: PLC0415
        GemmaFeaturesExtractorV2,
    )
    from ltx_core_mlx.utils.weights import load_split_safetensors  # noqa: PLC0415

    model = downloaded(MODEL, MODEL_FILES)
    config = LTXModelConfig.from_checkpoint_dir(model)
    extractor = GemmaFeaturesExtractorV2(double_precision_rope=config.double_precision_rope)
    weights = load_split_safetensors(model / "connector.safetensors", prefix="connector.")
    extractor.connector.load_weights(list(weights.items()))
    embeddings = {}
    for prompt, (layers, mask) in states.items():
        embeddings[prompt] = extractor(layers, attention_mask=mask)
        mx.eval(embeddings[prompt])
    return embeddings
