"""`reelforge run "<topic>"`: every pipeline step in order, then the path of the final video.

`reelforge run --job-dir <dir>` resumes a job: finished steps are skipped without loading their
model. `reelforge regenerate <dir> --scene N` redoes one scene and the final video.

Each step declares its model; the model manager (`pipeline/manager.py`) loads it when the step
starts and unloads it when the step ends, so only one model is in memory at a time. Local providers
are imported only when their step starts, so this module imports on any platform.
"""

import argparse
import sys
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from reelforge.pipeline import assemble, depth, keyframes, motion, script, subtitles, voice
from reelforge.pipeline.assemble import AssembleError
from reelforge.pipeline.job import JobError, finished, regenerate_scene
from reelforge.pipeline.job import topic as job_topic
from reelforge.pipeline.manager import GB, PEAK_LIMIT, NoModel, Step, StepMetrics, run_step
from reelforge.pipeline.script import ScriptError
from reelforge.pipeline.subtitles import SubtitlesError
from reelforge.providers.cloud.jobs import CloudError
from reelforge.providers.depth import DepthProvider
from reelforge.providers.image import ImageError, ImageProvider
from reelforge.providers.llm import LLMError, LLMProvider
from reelforge.providers.motion import MotionError, MotionProvider, VideoProvider
from reelforge.providers.transcribe import TranscribeProvider
from reelforge.providers.voice import VoiceProvider

# Errors whose message says what to do; anything else is a bug and shows its traceback.
STEP_ERRORS = (
    AssembleError, CloudError, ImageError, JobError, LLMError, MotionError, ScriptError,
    SubtitlesError,
)  # fmt: skip


@dataclass(frozen=True)
class Providers:
    """One factory per step, called when that step starts."""

    llm: Callable[[], LLMProvider]
    images: Callable[[], ImageProvider]
    depth: Callable[[], DepthProvider]
    voice: Callable[[], VoiceProvider]
    transcriber: Callable[[], TranscribeProvider]
    motion: Callable[[], MotionProvider]
    # Opt-in, experimental: renders scenes marked `motion: video` (stage 8).
    video: Callable[[], VideoProvider] | None = None


def local_providers(video: bool = False) -> Providers:
    def llm() -> LLMProvider:
        from reelforge.providers.local.ollama import OllamaProvider

        return OllamaProvider()

    def images() -> ImageProvider:
        from reelforge.providers.local.mflux import MfluxProvider

        return MfluxProvider()

    def depth_model() -> DepthProvider:
        from reelforge.providers.local.depth_anything import DepthAnythingProvider

        return DepthAnythingProvider()

    def voice_model() -> VoiceProvider:
        from reelforge.providers.local.kokoro import KokoroProvider

        return KokoroProvider()

    def transcriber() -> TranscribeProvider:
        from reelforge.providers.local.whisper import WhisperProvider

        return WhisperProvider()

    def motion_renderer() -> MotionProvider:
        from reelforge.providers.local.parallax import ParallaxProvider

        return ParallaxProvider()

    def video_renderer() -> VideoProvider:
        from reelforge.providers.local.ltx_video import LtxVideoProvider

        return LtxVideoProvider()

    return Providers(
        llm,
        images,
        depth_model,
        voice_model,
        transcriber,
        motion_renderer,
        video_renderer if video else None,
    )


class JobProviders(BaseModel):
    """What a client may choose per job. Only the voice: fal and Replicate stay fixture-only."""

    model_config = ConfigDict(extra="forbid")

    voice: Literal["kokoro", "elevenlabs"] = "kokoro"


def job_providers(choice: JobProviders) -> Providers:
    """The providers for one job: the local ones, with the voice the job chose."""
    providers = local_providers()
    if choice.voice == "kokoro":
        return providers

    def elevenlabs() -> VoiceProvider:
        from reelforge.providers.cloud.elevenlabs import ElevenLabsProvider

        return ElevenLabsProvider()

    return replace(providers, voice=elevenlabs)


def steps(topic: str, providers: Providers) -> list[Step[Any]]:
    """The steps in the order of docs/architecture/pipeline.md: motion needs the voice WAVs."""
    return [
        Step("script", providers.llm, lambda job, llm: script.run(topic, job, llm)),
        Step("keyframes", providers.images, keyframes.run),
        Step("depth", providers.depth, depth.run),
        Step("voice", providers.voice, voice.run),
        Step("subtitles", providers.transcriber, subtitles.run),
        motion_step(providers),
        Step("assemble", NoModel, lambda job, _: assemble.run(job)),
    ]


def motion_step(providers: Providers) -> Step[Any]:
    if providers.video is None:
        # ffmpeg renders, no model.
        return Step("motion", NoModel, lambda job, _: motion.run(job, providers.motion()))
    # The video model (LTX-Video in ComfyUI) loads on the first `video` scene and unloads after.
    return Step(
        "motion",
        providers.video,
        lambda job, video: motion.run(job, providers.motion(), video=video),
    )


def run_pipeline(
    topic: str,
    job_dir: Path,
    providers: Providers,
    report: Callable[[str], None] = print,
    on_step: Callable[[str, StepMetrics | None], None] = lambda name, metrics: None,
) -> Path:
    """Run every step that is not finished yet; a new or half-done job folder works the same.

    `on_step` is called as a step that runs starts (no metrics) and finishes; finished steps are
    skipped without a call.
    """
    plan = steps(topic, providers)
    for number, step in enumerate(plan, start=1):
        prefix = f"[{number}/{len(plan)}] {step.name}"
        if finished(job_dir, step.name):
            report(f"{prefix} already done")
            continue
        report(prefix)
        on_step(step.name, None)
        metrics = run_step(step, job_dir)
        on_step(step.name, metrics)
        report(f"{prefix} done in {metrics.seconds:.1f} s, peak {metrics.peak_bytes / GB:.1f} GB")
        if metrics.peak_bytes > PEAK_LIMIT:
            report(f"{prefix} went over the {PEAK_LIMIT / GB:.0f} GB peak-memory limit")
    return assemble.final_path(job_dir)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="reelforge", description="Turn a topic into a video.")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="run every unfinished step and write assemble/final.mp4")
    run.add_argument(
        "topic",
        nargs="?",
        help='what the video explains, such as "Why octopuses have three hearts"; '
        "leave it out to resume the job in --job-dir",
    )
    run.add_argument(
        "--job-dir",
        type=Path,
        help="folder for the job's files (default: jobs/<date-time>); an existing job resumes",
    )
    regenerate = commands.add_parser(
        "regenerate", help="redo one scene of a job from its keyframe on, then the final video"
    )
    regenerate.add_argument("job_dir", type=Path, help="the job's folder")
    regenerate.add_argument("--scene", type=int, required=True, help="scene number, from 1")
    regenerate.add_argument(
        "--prompt",
        help="a new image prompt for the scene (default: keep it and draw a new variant)",
    )
    for command in (run, regenerate):
        command.add_argument(
            "--video",
            action="store_true",
            help="render `motion: video` scenes with LTX-Video in ComfyUI (experimental, slow)",
        )
    args = parser.parse_args(argv)

    if args.command == "run" and args.topic is None and args.job_dir is None:
        parser.error("run needs a topic, or --job-dir to resume a job")
    job_dir: Path = args.job_dir or Path("jobs") / datetime.now().strftime("%Y%m%d-%H%M%S")
    print(f"Job folder: {job_dir}")
    try:
        if args.command == "regenerate":
            deleted = regenerate_scene(job_dir, args.scene, args.prompt)
            print(f"Scene {args.scene}: deleted {len(deleted)} files")
        topic = args.topic if args.command == "run" and args.topic else job_topic(job_dir)
        final = run_pipeline(topic, job_dir, local_providers(video=args.video))
    except STEP_ERRORS as error:
        print(f"Failed: {error}", file=sys.stderr)
        return 1
    print(f"Video: {final}")
    return 0
