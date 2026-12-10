"""Step 7, `assemble`: clips, voice-over and captions become `assemble/final.mp4`.

ffmpeg joins the scenes with its `concat` filter, which pads each scene's audio with silence to
the length of its clip. Captions are drawn with Pillow, one transparent PNG per group of words,
and laid over the video while their words are spoken: Homebrew's ffmpeg has neither `subtitles`
(libass) nor `drawtext` (freetype).
"""

import math
import os
import subprocess
import tempfile
import wave
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from reelforge.pipeline.script import Script
from reelforge.pipeline.subtitles import Subtitles
from reelforge.providers.transcribe import Word

WIDTH = 1080
HEIGHT = 1920
FPS = 30
# A caption shows at most this many words, and ends early after punctuation.
CAPTION_WORDS = 3
# A scene's last caption stays this long after its last word, within the scene.
CAPTION_HOLD = 0.4
# Centre of the captions, as a share of the height: above the controls of short-video apps.
CAPTION_Y = 0.7
CAPTION_MAX_WIDTH = 0.88
FONT_SIZE = 84
STROKE = 7
# Tried in order; Pillow looks for them in the system font folders.
FONTS = ("Arial Bold.ttf", "DejaVuSans-Bold.ttf")


Font = ImageFont.FreeTypeFont | ImageFont.ImageFont


class AssembleError(Exception):
    """The video could not be assembled; the message says why and is shown to the user."""


@dataclass(frozen=True)
class Caption:
    text: str
    start: float
    end: float


def final_path(job_dir: Path) -> Path:
    return job_dir / "assemble" / "final.mp4"


def scene_files(job_dir: Path, number: int) -> tuple[Path, Path, Path]:
    name = f"scene-{number:02d}"
    return (
        job_dir / "motion" / f"{name}.mp4",
        job_dir / "voice" / f"{name}.wav",
        job_dir / "subtitles" / f"{name}.json",
    )


def group_words(words: Sequence[Word]) -> list[list[Word]]:
    groups: list[list[Word]] = []
    current: list[Word] = []
    for word in words:
        current.append(word)
        if len(current) == CAPTION_WORDS or word.text[-1] in ".,!?;:":
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def scene_captions(words: Sequence[Word], offset: float, length: float) -> list[Caption]:
    """Captions of one scene, in seconds from the start of the video.

    A caption stays until the next one starts, so the text never flickers off between words.
    """
    groups = group_words(words)
    captions = []
    for index, group in enumerate(groups):
        start = group[0].start
        if index + 1 < len(groups):
            end = groups[index + 1][0].start
        else:
            end = min(group[-1].end + CAPTION_HOLD, length)
        if end > start:
            text = " ".join(word.text for word in group)
            captions.append(Caption(text, offset + start, offset + end))
    return captions


def load_font(size: int) -> Font:
    for name in FONTS:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def wrap(text: str, font: Font, max_width: float) -> str:
    """Break the caption into lines no wider than `max_width`, keeping words whole."""
    lines: list[str] = []
    for word in text.split():
        candidate = f"{lines[-1]} {word}" if lines else word
        if lines and font.getlength(candidate) <= max_width:
            lines[-1] = candidate
        else:
            lines.append(word)
    return "\n".join(lines)


def draw_caption(text: str, font: Font, path: Path) -> tuple[int, int]:
    """Write white text with a black outline to a transparent PNG cropped to the text, and
    return its size."""
    text = wrap(text, font, WIDTH * CAPTION_MAX_WIDTH)
    measure = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    left, top, right, bottom = measure.multiline_textbbox(
        (0, 0), text, font=font, stroke_width=STROKE, align="center"
    )
    size = (math.ceil(right - left), math.ceil(bottom - top))
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    ImageDraw.Draw(image).multiline_text(
        (-left, -top),
        text,
        font=font,
        fill="white",
        stroke_width=STROKE,
        stroke_fill="black",
        align="center",
    )
    image.save(path)
    return image.size


def wav_seconds(path: Path) -> float:
    with wave.open(str(path), "rb") as audio:
        return audio.getnframes() / audio.getframerate()


def clip_seconds(path: Path, ffprobe: str) -> float:
    command = [
        ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path),
    ]  # fmt: skip
    result = run_tool(command, ffprobe)
    try:
        return float(result.strip())
    except ValueError as error:
        raise AssembleError(f"ffprobe could not read the length of {path.name}.") from error


def run_tool(command: list[str], name: str) -> str:
    try:
        result = subprocess.run(command, capture_output=True, text=True, check=False)
    except FileNotFoundError as error:
        raise AssembleError(
            f"{name} is not installed. Install ffmpeg with `brew install ffmpeg`."
        ) from error
    if result.returncode != 0:
        raise AssembleError(f"{name} failed: {result.stderr.strip()}")
    return result.stdout


def build_command(
    clips: Sequence[Path],
    wavs: Sequence[Path],
    overlays: Sequence[tuple[Path, int, int, Caption]],
    output: Path,
    ffmpeg: str = "ffmpeg",
) -> list[str]:
    """`overlays` are caption PNGs with their top-left corner and the time they are shown."""
    count = len(clips)
    graph = [
        f"[{n}:v]scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=decrease,"
        f"pad={WIDTH}:{HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={FPS}[v{n}];"
        f"[{count + n}:a]aformat=sample_rates=48000:channel_layouts=stereo[a{n}]"
        for n in range(count)
    ]
    segments = "".join(f"[v{n}][a{n}]" for n in range(count))
    graph.append(f"{segments}concat=n={count}:v=1:a=1[c0][audio]")
    for n, (_, x, y, caption) in enumerate(overlays):
        graph.append(
            f"[c{n}][{2 * count + n}:v]overlay=x={x}:y={y}"
            f":enable='gte(t,{caption.start:.3f})*lt(t,{caption.end:.3f})'[c{n + 1}]"
        )
    graph.append(f"[c{len(overlays)}]format=yuv420p[video]")
    inputs = [arg for path in [*clips, *wavs] for arg in ("-i", str(path))]
    inputs += [arg for path, _, _, _ in overlays for arg in ("-i", str(path))]
    return [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        *inputs,
        "-filter_complex", ";".join(graph),
        "-map", "[video]", "-map", "[audio]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "160k",
        "-movflags", "+faststart", "-f", "mp4", str(output),
    ]  # fmt: skip


def run(job_dir: Path, ffmpeg: str = "ffmpeg", ffprobe: str = "ffprobe") -> Path:
    """Join every scene's clip and voice-over, burn in the captions, write `final.mp4`."""
    script = Script.model_validate_json((job_dir / "script" / "script.json").read_text("utf-8"))
    files = [scene_files(job_dir, n) for n in range(1, len(script.scenes) + 1)]
    missing = [f"{path.parent.name}/{path.name}" for f in files for path in f if not path.exists()]
    if missing:
        raise AssembleError(
            f"Missing {', '.join(missing)}. Run the motion, voice and subtitles steps first."
        )
    captions: list[Caption] = []
    offset = 0.0
    for clip, wav, subtitles in files:
        # `concat` makes each scene as long as its longer stream.
        length = max(clip_seconds(clip, ffprobe), wav_seconds(wav))
        words = Subtitles.model_validate_json(subtitles.read_text("utf-8")).words
        captions += scene_captions(words, offset, length)
        offset += length

    output = final_path(job_dir)
    output.parent.mkdir(parents=True, exist_ok=True)
    font = load_font(FONT_SIZE)
    with tempfile.TemporaryDirectory(dir=output.parent) as folder:
        overlays = []
        for n, caption in enumerate(captions, start=1):
            png = Path(folder) / f"caption-{n:03d}.png"
            width, height = draw_caption(caption.text, font, png)
            overlays.append(
                (png, (WIDTH - width) // 2, round(HEIGHT * CAPTION_Y - height / 2), caption)
            )
        # Rendered under a temporary name, then renamed, so a crash never leaves a video that
        # looks finished.
        temporary = output.with_suffix(".tmp.mp4")
        clips = [clip for clip, _, _ in files]
        wavs = [wav for _, wav, _ in files]
        run_tool(build_command(clips, wavs, overlays, temporary, ffmpeg), ffmpeg)
    os.replace(temporary, output)
    return output
