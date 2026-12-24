from collections.abc import Iterable
from dataclasses import dataclass

from reelforge.core.settings import ELEVENLABS_KEY, FAL_KEY, REPLICATE_KEY
from reelforge.modules.workflows.domain.violations import ProviderKeyMissingError


@dataclass(frozen=True)
class Provider:
    title: str
    key: str | None = None
    live: bool = False
    draws_from_reference: bool = False

    @property
    def local(self) -> bool:
        return self.key is None


PROVIDERS: dict[str, Provider] = {
    "ollama": Provider("Ollama, Qwen3 8B"),
    "qwen3-vl": Provider("Ollama, Qwen3-VL 8B"),
    "flux2-klein": Provider("mflux, FLUX.2 klein 4B", draws_from_reference=True),
    "mflux": Provider("mflux, FLUX.1 schnell"),
    "fal-flux": Provider("fal, FLUX.1 schnell", FAL_KEY),
    "replicate-flux": Provider("Replicate, FLUX.1 schnell", REPLICATE_KEY),
    "depth-anything": Provider("Depth Anything V2 Small"),
    "kokoro": Provider("Kokoro"),
    "elevenlabs": Provider("ElevenLabs", ELEVENLABS_KEY, live=True),
    "whisper": Provider("mlx-whisper"),
    "parallax": Provider("Depth parallax, ffmpeg"),
    "fal-kling": Provider("fal, Kling O3", FAL_KEY),
    "fal-veo": Provider("fal, Veo 3 Fast", FAL_KEY),
    "replicate-kling": Provider("Replicate, Kling 2.6", REPLICATE_KEY),
    "ltx-video": Provider("LTX-Video in ComfyUI"),
}


KEYS_SET: set[str] = set()


def use_keys(names: Iterable[str]) -> None:
    KEYS_SET.clear()
    KEYS_SET.update(names)


def has_key(variable: str) -> bool:
    return variable in KEYS_SET


def is_available(provider: Provider) -> bool:
    return provider.key is None or has_key(provider.key)


def available(provider: str) -> str:
    key = PROVIDERS[provider].key
    if key is not None and not has_key(key):
        raise ProviderKeyMissingError(provider, key)
    return provider
