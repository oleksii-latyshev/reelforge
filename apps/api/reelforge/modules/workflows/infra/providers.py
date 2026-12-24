from collections.abc import Callable, Mapping
from importlib import import_module
from typing import Any, Literal

from reelforge.core import ELEVENLABS_KEY, FAL_KEY, REPLICATE_KEY, Settings
from reelforge.modules.steps import server_stopped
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


def flux1(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        return adapter("local.mflux", "MfluxProvider")(settings.mac.peak_limit)

    return make


def fal_flux(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        queue = adapter("cloud.fal", "FalQueue")(settings.keys[FAL_KEY])
        return adapter("cloud.fal", "FalImages")(queue)

    return make


def replicate_flux(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        runner = adapter("cloud.replicate", "ReplicateRunner")(settings.keys[REPLICATE_KEY])
        return adapter("cloud.replicate", "ReplicateImages")(runner)

    return make


def fal_motion(settings: Settings, model: Literal["kling", "veo"]) -> Callable[[], object]:
    def make() -> object:
        queue = adapter("cloud.fal", "FalQueue")(settings.keys[FAL_KEY])
        return adapter("cloud.fal", "FalMotion")(queue, model)

    return make


def replicate_kling(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        runner = adapter("cloud.replicate", "ReplicateRunner")(settings.keys[REPLICATE_KEY])
        return adapter("cloud.replicate", "ReplicateMotion")(runner)

    return make


def elevenlabs(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        return adapter("cloud.elevenlabs", "ElevenLabsProvider")(settings.keys.get(ELEVENLABS_KEY))

    return make


def ltx_video(settings: Settings) -> Callable[[], object]:
    def make() -> object:
        return adapter("local.ltx_video", "LtxVideoProvider")(
            scene_prompts, settings.comfyui_home, stopped=server_stopped
        )

    return make


def default_providers(settings: Settings) -> dict[str, Callable[[], Any]]:
    return {
        "ollama": lazy("local.ollama", "OllamaProvider"),
        "qwen3-vl": lazy("local.ollama", "OllamaVisionProvider"),
        "flux2-klein": lazy("local.flux2_klein", "Flux2KleinProvider"),
        "mflux": flux1(settings),
        "fal-flux": fal_flux(settings),
        "replicate-flux": replicate_flux(settings),
        "depth-anything": lazy("local.depth_anything", "DepthAnythingProvider"),
        "kokoro": lazy("local.kokoro", "KokoroProvider"),
        "elevenlabs": elevenlabs(settings),
        "whisper": lazy("local.whisper", "WhisperProvider"),
        "parallax": lazy("local.parallax", "ParallaxProvider"),
        "fal-kling": fal_motion(settings, "kling"),
        "fal-veo": fal_motion(settings, "veo"),
        "replicate-kling": replicate_kling(settings),
        "ltx-video": ltx_video(settings),
    }
