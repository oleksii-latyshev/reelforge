import os
from dataclasses import dataclass

from reelforge.modules.workflows.domain.violations import ProviderKeyMissingError


@dataclass(frozen=True)
class Provider:
    title: str
    key: str | None = None
    live: bool = False

    @property
    def local(self) -> bool:
        return self.key is None


FAL_KEY = "FAL_KEY"
REPLICATE_KEY = "REPLICATE_API_TOKEN"
ELEVENLABS_KEY = "ELEVENLABS_API_KEY"

PROVIDERS: dict[str, Provider] = {
    "ollama": Provider("Ollama, Qwen3 8B"),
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


def is_available(provider: Provider) -> bool:
    return provider.key is None or bool(os.environ.get(provider.key))


def available(provider: str) -> str:
    key = PROVIDERS[provider].key
    if key is not None and not os.environ.get(key):
        raise ProviderKeyMissingError(provider, key)
    return provider
