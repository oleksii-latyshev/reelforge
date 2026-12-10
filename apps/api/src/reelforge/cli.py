"""`reelforge run "<topic>"`: every pipeline step in order, then the path of the final video.

Each step creates its provider when it starts and unloads the model when it ends, so only one
model is in memory at a time. Local providers are imported only when their step starts, so this
module imports on any platform.
"""

import argparse
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from reelforge.pipeline import assemble, depth, keyframes, motion, script, subtitles, voice
from reelforge.pipeline.assemble import AssembleError
from reelforge.pipeline.script import ScriptError
from reelforge.pipeline.subtitles import SubtitlesError
from reelforge.providers.depth import DepthProvider
from reelforge.providers.image import ImageError, ImageProvider
from reelforge.providers.llm import LLMError, LLMProvider
from reelforge.providers.motion import MotionError, MotionProvider
from reelforge.providers.transcribe import TranscribeProvider
from reelforge.providers.voice import VoiceProvider

# Errors whose message says what to do; anything else is a bug and shows its traceback.
STEP_ERRORS = (AssembleError, ImageError, LLMError, MotionError, ScriptError, SubtitlesError)


@dataclass(frozen=True)
class Providers:
    """One factory per step, called when that step starts."""

    llm: Callable[[], LLMProvider]
    images: Callable[[], ImageProvider]
    depth: Callable[[], DepthProvider]
    voice: Callable[[], VoiceProvider]
    transcriber: Callable[[], TranscribeProvider]
    motion: Callable[[], MotionProvider]


def local_providers() -> Providers:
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

    return Providers(llm, images, depth_model, voice_model, transcriber, motion_renderer)


def steps(topic: str, providers: Providers) -> list[tuple[str, Callable[[Path], object]]]:
    """The steps in the order of docs/architecture/pipeline.md: motion needs the voice WAVs."""
    return [
        ("script", lambda job: script.run(topic, job, providers.llm())),
        ("keyframes", lambda job: keyframes.run(job, providers.images())),
        ("depth", lambda job: depth.run(job, providers.depth())),
        ("voice", lambda job: voice.run(job, providers.voice())),
        ("subtitles", lambda job: subtitles.run(job, providers.transcriber())),
        ("motion", lambda job: motion.run(job, providers.motion())),
        ("assemble", assemble.run),
    ]


def run_pipeline(
    topic: str, job_dir: Path, providers: Providers, report: Callable[[str], None] = print
) -> Path:
    plan = steps(topic, providers)
    for number, (name, step) in enumerate(plan, start=1):
        report(f"[{number}/{len(plan)}] {name}")
        started = time.monotonic()
        step(job_dir)
        report(f"[{number}/{len(plan)}] {name} done in {time.monotonic() - started:.1f} s")
    return assemble.final_path(job_dir)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="reelforge", description="Turn a topic into a video.")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="run every step and write assemble/final.mp4")
    run.add_argument(
        "topic", help='what the video explains, such as "Why octopuses have three hearts"'
    )
    run.add_argument(
        "--job-dir",
        type=Path,
        help="folder for the job's files (default: jobs/<date-time>)",
    )
    args = parser.parse_args(argv)

    job_dir: Path = args.job_dir or Path("jobs") / datetime.now().strftime("%Y%m%d-%H%M%S")
    print(f"Job folder: {job_dir}")
    try:
        final = run_pipeline(args.topic, job_dir, local_providers())
    except STEP_ERRORS as error:
        print(f"Failed: {error}", file=sys.stderr)
        return 1
    print(f"Video: {final}")
    return 0
