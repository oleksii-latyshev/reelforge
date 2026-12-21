import os
from collections.abc import Callable, Mapping
from importlib import import_module
from typing import Any, Literal

from reelforge.modules.steps import server_stopped
from reelforge.modules.workflows.domain.providers import FAL_KEY, REPLICATE_KEY
from reelforge.modules.workflows.infra.video_prompts import scene_prompts

Providers = Mapping[str, Callable[[], Any]]


def adapter(module: str, name: str) -> Callable[..., object]:
    found: Callable[..., object] = getattr(
        import_module(f"reelforge.modules.providers.infra.{module}"), name
    )
    return found


def lazy(module: str, name: str) -> Callable[[], object]:
    def make() -> object:
        return adapter(module, name)()

    return make


def fal_flux() -> object:
    return adapter("cloud.fal", "FalImages")(adapter("cloud.fal", "FalQueue")(os.environ[FAL_KEY]))


def replicate_flux() -> object:
    runner = adapter("cloud.replicate", "ReplicateRunner")(os.environ[REPLICATE_KEY])
    return adapter("cloud.replicate", "ReplicateImages")(runner)


def fal_motion(model: Literal["kling", "veo"]) -> Callable[[], object]:
    def make() -> object:
        queue = adapter("cloud.fal", "FalQueue")(os.environ[FAL_KEY])
        return adapter("cloud.fal", "FalMotion")(queue, model)

    return make


def replicate_kling() -> object:
    runner = adapter("cloud.replicate", "ReplicateRunner")(os.environ[REPLICATE_KEY])
    return adapter("cloud.replicate", "ReplicateMotion")(runner)


def ltx_video() -> object:
    return adapter("local.ltx_video", "LtxVideoProvider")(scene_prompts, stopped=server_stopped)


def default_providers() -> dict[str, Callable[[], Any]]:
    return {
        "ollama": lazy("local.ollama", "OllamaProvider"),
        "mflux": lazy("local.mflux", "MfluxProvider"),
        "fal-flux": fal_flux,
        "replicate-flux": replicate_flux,
        "depth-anything": lazy("local.depth_anything", "DepthAnythingProvider"),
        "kokoro": lazy("local.kokoro", "KokoroProvider"),
        "elevenlabs": lazy("cloud.elevenlabs", "ElevenLabsProvider"),
        "whisper": lazy("local.whisper", "WhisperProvider"),
        "parallax": lazy("local.parallax", "ParallaxProvider"),
        "fal-kling": fal_motion("kling"),
        "fal-veo": fal_motion("veo"),
        "replicate-kling": replicate_kling,
        "ltx-video": ltx_video,
    }
