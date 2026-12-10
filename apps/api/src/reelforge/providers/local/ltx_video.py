"""LTX-Video 2B image-to-video through ComfyUI, the opt-in `MotionProvider` for `video` scenes.

Experimental (docs/architecture/pipeline.md#depth-and-motion). The graph follows ComfyUI's
official LTXV image-to-video example (comfyanonymous.github.io/ComfyUI_examples/ltxv/) with core
nodes only; the node inputs are those of `comfy_extras/nodes_lt.py` and `nodes_video.py`.
LTX-Video needs a width and height divisible by 32 and 8n + 1 frames.

Memory, measured on the M1 Pro 16 GB (docs/engineering/benchmarks.md), shapes the graphs:

- The text encoder (T5-XXL, 9 GB) and the video model do not fit together, and ComfyUI loads them
  in no fixed order. So the first `video` scene runs `encode_workflow` alone: T5 encodes every
  `video` scene's prompt and the negative prompt, and `SaveConditioning` writes them. Each scene's
  `workflow` reads them with `ConditioningLoader` and never loads T5.
- ComfyUI is restarted after encoding: freeing T5 leaves 4 GB in the process.
- The diffusion model and the VAE load from separate files (`UNETLoader`, `VAELoader`): loading
  the whole checkpoint briefly held both twice, 11.3 GB.
- The VAE decodes in tiles of 16 frames; decoding 97 frames at once peaked at 13.1 GB.

The model renders a few seconds at a low resolution; ffmpeg then fills the scene's length (slowing
the clip down a little, then holding its last frame) and scales it to the pipeline's 1080×1920 at
30 fps, like a parallax clip.
"""

import math
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from reelforge.pipeline.motion import camera_move
from reelforge.pipeline.script import Script
from reelforge.providers.cloud.jobs import motion_prompt
from reelforge.providers.local.comfyui import ComfyUI
from reelforge.providers.local.parallax import FPS, HEIGHT, WIDTH, frame_count
from reelforge.providers.motion import CameraMove, MotionError

# Files in ComfyUI's models/diffusion_models, models/vae and models/text_encoders; the first two are
# split from the checkpoint by apps/api/scripts/split_ltxv_checkpoint.py
# (docs/engineering/repository.md).
DIFFUSION_MODEL = "ltxv-2b-0.9.8-distilled-model.safetensors"
VAE = "ltxv-2b-0.9.8-distilled-vae.safetensors"
TEXT_ENCODER = "t5xxl_fp16.safetensors"
# 9:16 at about the pixel count of the official 768×512 example.
RENDER_WIDTH = 480
RENDER_HEIGHT = 832
RENDER_FPS = 24
MAX_FRAMES = 97  # About 4 s at 24 fps.
# The distilled model is trained for few steps without classifier-free guidance.
STEPS = 8
CFG = 1.0
SEED = 2026
# A generated clip may be slowed down this much to fill its scene; after that, its last frame holds.
MAX_STRETCH = 1.5
NEGATIVE = "worst quality, inconsistent motion, blurry, jittery, distorted, watermark, text"


def render_frames(seconds: float, fps: int = RENDER_FPS, most: int = MAX_FRAMES) -> int:
    """The 8n + 1 frames LTX-Video renders for a scene: enough for `seconds`, at most `most`."""
    needed = math.ceil(round(seconds * fps, 6))
    return min(8 * math.ceil(max(needed - 1, 8) / 8) + 1, most)


# ComfyUI's `embeddings` folder in the provider's own folder (an extra model-paths file).
CONDITIONING = "conditioning"


def conditioning_file(name: str) -> str:
    """The file `SaveConditioning` writes first for prefix `conditioning/<name>`."""
    return f"{name}_00001_.safetensors"


def scene_prompts(job_dir: Path) -> dict[str, str]:
    """A prompt per `video` scene, keyed like its keyframe: what the keyframe shows, then the move.

    A prompt with the camera move alone let the model drift off the keyframe within two seconds
    (a cartoon octopus became a person).
    """
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    return {
        f"scene-{number:02d}": (
            f"{scene.image_prompt}. {script.style}. {script.character} keeps the same look and "
            f"shape throughout. {motion_prompt(camera_move(number))}"
        )
        for number, scene in enumerate(script.scenes, start=1)
        if scene.motion == "video"
    }


def encode_workflow(prompts: dict[str, str]) -> dict[str, Any]:
    """The API-format graph that encodes every prompt once and saves the conditionings."""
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
    """The API-format graph: keyframe and saved prompts in, an H.264 MP4 under `prefix` out."""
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
    clip: Path, frames: int, seconds: float, output: Path, ffmpeg: str = "ffmpeg"
) -> list[str]:
    """Scale a generated clip to 1080×1920 at 30 fps and make it exactly as long as its scene."""
    stretch = min(max(seconds * RENDER_FPS / frames, 1.0), MAX_STRETCH)
    graph = (
        f"setpts={stretch:.6f}*PTS,fps={FPS},"
        f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase:flags=lanczos,"
        f"crop={WIDTH}:{HEIGHT},tpad=stop=-1:stop_mode=clone,format=yuv420p"
    )
    return [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        "-i", str(clip),
        "-vf", graph, "-frames:v", str(frame_count(seconds)), "-r", str(FPS),
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-movflags", "+faststart", "-an", "-f", "mp4", str(output),
    ]  # fmt: skip


def comfyui_home() -> Path:
    return Path(os.environ.get("REELFORGE_COMFYUI", Path.home() / "ComfyUI")).expanduser()


class LtxVideoProvider:
    """Starts ComfyUI on the first `video` scene; `unload` stops it, and the model with it."""

    def __init__(self, server: ComfyUI | None = None, ffmpeg: str = "ffmpeg") -> None:
        # ComfyUI keeps every upload and render; a folder of our own is removed on `unload`.
        self.folder = tempfile.TemporaryDirectory(prefix="reelforge-comfyui-")
        paths = Path(self.folder.name) / "extra_model_paths.yaml"
        paths.write_text(
            f"reelforge:\n  base_path: {self.folder.name}\n  embeddings: {CONDITIONING}\n",
            encoding="utf-8",
        )
        self.encoded = False
        self.prompts: dict[str, str] = {}
        self.server = server or ComfyUI(
            comfyui_home(),
            arguments=(
                "--input-directory", self.folder.name,
                "--output-directory", self.folder.name,
                "--extra-model-paths-config", str(paths),
                # Keep no node outputs: a clip's latents and frames go once it is saved.
                "--cache-none",
                # Read weights from disk as needed instead of copying the whole file into RAM
                # first; that copy pushed loading the checkpoint to 11.3 GB.
                "--fast-disk",
            ),
        )  # fmt: skip
        self.ffmpeg = ffmpeg

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        # The depth map is not used: the video model moves the camera itself.
        # Keyframes are `<job>/keyframes/scene-NN.png` (docs/architecture/pipeline.md).
        scene = keyframe.stem
        if not self.encoded:
            self.prompts = scene_prompts(keyframe.parent.parent)
            self.server.ensure_started()
            self.server.run(encode_workflow(self.prompts))
            self.server.stop()
            self.encoded = True
        if scene not in self.prompts:
            raise MotionError(f"{scene} is not marked 'video' in script.json.")
        self.server.ensure_started()
        frames = render_frames(seconds)
        image = self.server.upload(keyframe)
        outputs = self.server.run(workflow(image, scene, frames, "reelforge/clip"))
        files = outputs.get("save", {}).get("images", [])
        if not files:
            raise MotionError("ComfyUI finished without saving a clip.")
        with tempfile.TemporaryDirectory() as folder:
            clip = Path(folder) / "clip.mp4"
            clip.write_bytes(self.server.download(files[0]))
            command = fit_command(clip, frames, seconds, output, self.ffmpeg)
            try:
                result = subprocess.run(command, capture_output=True, text=True, check=False)
            except FileNotFoundError as error:
                raise MotionError(
                    "ffmpeg is not installed. Install it with `brew install ffmpeg`."
                ) from error
        if result.returncode != 0:
            raise MotionError(f"ffmpeg could not render {output.name}: {result.stderr.strip()}")

    def unload(self) -> None:
        self.server.stop()
        self.folder.cleanup()
