import math
import os
import subprocess
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

from reelforge.modules.providers.domain.media import ClipRequest
from reelforge.modules.providers.errors import (
    FfmpegFailedError,
    FfmpegMissingError,
    NoClipSavedError,
    SceneNotVideoError,
)
from reelforge.modules.providers.infra.local.comfyui import ComfyUI, Stopped, ignore_stopped
from reelforge.modules.providers.infra.local.parallax import FPS, HEIGHT, WIDTH, frame_count

DIFFUSION_MODEL = "ltxv-2b-0.9.8-distilled-model.safetensors"
VAE = "ltxv-2b-0.9.8-distilled-vae.safetensors"
TEXT_ENCODER = "t5xxl_fp16.safetensors"
RENDER_WIDTH = 480
RENDER_HEIGHT = 832
RENDER_FPS = 24
MAX_FRAMES = 97
STEPS = 8
CFG = 1.0
SEED = 2026
MAX_STRETCH = 1.5
type ScenePrompts = Callable[[Path], dict[str, str]]

NEGATIVE = "worst quality, inconsistent motion, blurry, jittery, distorted, watermark, text"


def render_frames(seconds: float, fps: int = RENDER_FPS, most: int = MAX_FRAMES) -> int:
    needed = math.ceil(round(seconds * fps, 6))
    return min(8 * math.ceil(max(needed - 1, 8) / 8) + 1, most)


CONDITIONING = "conditioning"


def conditioning_file(name: str) -> str:
    return f"{name}_00001_.safetensors"


def encode_workflow(prompts: dict[str, str]) -> dict[str, Any]:
    texts = prompts | {"negative": NEGATIVE}
    graph: dict[str, Any] = {
        "text_encoder": {
            "class_type": "CLIPLoader",
            "inputs": {"clip_name": TEXT_ENCODER, "type": "ltxv"},
        },
    }
    for name, text in texts.items():
        graph[f"encode_{name}"] = {
            "class_type": "CLIPTextEncode",
            "inputs": {"text": text, "clip": ["text_encoder", 0]},
        }
        graph[f"save_{name}"] = {
            "class_type": "SaveConditioning",
            "inputs": {
                "conditioning": [f"encode_{name}", 0],
                "filename_prefix": f"{CONDITIONING}/{name}",
            },
        }
    return graph


def workflow(image: str, prompt: str, frames: int, prefix: str) -> dict[str, Any]:
    return {
        "model": {
            "class_type": "UNETLoader",
            "inputs": {"unet_name": DIFFUSION_MODEL, "weight_dtype": "default"},
        },
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": VAE}},
        "positive": {
            "class_type": "ConditioningLoader",
            "inputs": {"conditioning_name": conditioning_file(prompt)},
        },
        "negative": {
            "class_type": "ConditioningLoader",
            "inputs": {"conditioning_name": conditioning_file("negative")},
        },
        "keyframe": {"class_type": "LoadImage", "inputs": {"image": image}},
        "preprocess": {
            "class_type": "LTXVPreprocess",
            "inputs": {"image": ["keyframe", 0], "img_compression": 40},
        },
        "image_to_video": {
            "class_type": "LTXVImgToVideo",
            "inputs": {
                "positive": ["positive", 0],
                "negative": ["negative", 0],
                "vae": ["vae", 0],
                "image": ["preprocess", 0],
                "width": RENDER_WIDTH,
                "height": RENDER_HEIGHT,
                "length": frames,
                "batch_size": 1,
                "strength": 1.0,
            },
        },
        "conditioning": {
            "class_type": "LTXVConditioning",
            "inputs": {
                "positive": ["image_to_video", 0],
                "negative": ["image_to_video", 1],
                "frame_rate": float(RENDER_FPS),
            },
        },
        "scheduler": {
            "class_type": "LTXVScheduler",
            "inputs": {
                "steps": STEPS,
                "max_shift": 2.05,
                "base_shift": 0.95,
                "stretch": True,
                "terminal": 0.1,
                "latent": ["image_to_video", 2],
            },
        },
        "sampler_select": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
        "sampler": {
            "class_type": "SamplerCustom",
            "inputs": {
                "model": ["model", 0],
                "add_noise": True,
                "noise_seed": SEED,
                "cfg": CFG,
                "positive": ["conditioning", 0],
                "negative": ["conditioning", 1],
                "sampler": ["sampler_select", 0],
                "sigmas": ["scheduler", 0],
                "latent_image": ["image_to_video", 2],
            },
        },
        "decode": {
            "class_type": "VAEDecodeTiled",
            "inputs": {
                "samples": ["sampler", 0],
                "vae": ["vae", 0],
                "tile_size": 512,
                "overlap": 64,
                "temporal_size": 16,
                "temporal_overlap": 8,
            },
        },
        "video": {
            "class_type": "CreateVideo",
            "inputs": {"images": ["decode", 0], "fps": float(RENDER_FPS)},
        },
        "save": {
            "class_type": "SaveVideo",
            "inputs": {
                "video": ["video", 0],
                "filename_prefix": prefix,
                "format": "mp4",
            },
        },
    }


def fit_command(
    generated: Path, frames: int, clip: ClipRequest, ffmpeg: str = "ffmpeg"
) -> list[str]:
    stretch = min(max(clip.seconds * RENDER_FPS / frames, 1.0), MAX_STRETCH)
    graph = (
        f"setpts={stretch:.6f}*PTS,fps={FPS},"
        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={WIDTH}:{HEIGHT},tpad=stop=-1:stop_mode=clone,format=yuv420p"
    )
    return [
        ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-y",
        "-i",
        str(generated),
        "-vf",
        graph,
        "-frames:v",
        str(frame_count(clip.seconds)),
        "-r",
        str(FPS),
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "18",
        "-movflags",
        "+faststart",
        "-an",
        "-f",
        "mp4",
        str(clip.output),
    ]


def comfyui_home() -> Path:
    return Path(os.environ.get("REELFORGE_COMFYUI", Path.home() / "ComfyUI")).expanduser()


class LtxVideoProvider:
    def __init__(
        self,
        prompts: ScenePrompts,
        server: ComfyUI | None = None,
        ffmpeg: str = "ffmpeg",
        stopped: Stopped = ignore_stopped,
    ) -> None:
        self.folder = tempfile.TemporaryDirectory(prefix="reelforge-comfyui-")
        paths = Path(self.folder.name) / "extra_model_paths.yaml"
        paths.write_text(
            f"reelforge:\n  base_path: {self.folder.name}\n  embeddings: {CONDITIONING}\n",
            encoding="utf-8",
        )
        self.encoded = False
        self.scene_prompts = prompts
        self.prompts: dict[str, str] = {}
        self.server = server or ComfyUI(
            comfyui_home(),
            arguments=(
                "--input-directory",
                self.folder.name,
                "--output-directory",
                self.folder.name,
                "--extra-model-paths-config",
                str(paths),
                "--cache-none",
                "--fast-disk",
            ),
            stopped=stopped,
        )
        self.ffmpeg = ffmpeg

    def render(self, clip: ClipRequest) -> None:
        scene = clip.keyframe.stem
        if not self.encoded:
            self.prompts = self.scene_prompts(clip.keyframe.parent.parent)
            self.server.ensure_started()
            self.server.run(encode_workflow(self.prompts))
            self.server.stop()
            self.encoded = True
        if scene not in self.prompts:
            raise SceneNotVideoError(scene)
        self.server.ensure_started()
        frames = render_frames(clip.seconds)
        image = self.server.upload(clip.keyframe)
        outputs = self.server.run(workflow(image, scene, frames, "reelforge/clip"))
        files = outputs.get("save", {}).get("images", [])
        if not files:
            raise NoClipSavedError
        with tempfile.TemporaryDirectory() as folder:
            generated = Path(folder) / "clip.mp4"
            generated.write_bytes(self.server.download(files[0]))
            command = fit_command(generated, frames, clip, self.ffmpeg)
            try:
                result = subprocess.run(command, capture_output=True, text=True, check=False)  # noqa: S603
            except FileNotFoundError as error:
                raise FfmpegMissingError from error
        if result.returncode != 0:
            raise FfmpegFailedError(clip.output.name, result.stderr.strip())

    def unload(self) -> None:
        self.server.stop()
        self.folder.cleanup()
