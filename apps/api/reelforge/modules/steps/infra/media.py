import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from reelforge.modules.steps.domain.video import (
    CAPTION_MAX_WIDTH,
    FONTS,
    STROKE,
    VIDEO_WIDTH,
)
from reelforge.modules.steps.errors import (
    ClipLengthUnreadableError,
    ToolFailedError,
    ToolMissingError,
)

Font = ImageFont.FreeTypeFont | ImageFont.ImageFont


def run_tool(command: list[str], name: str) -> str:
    try:
        result = subprocess.run(command, capture_output=True, text=True, check=False)  # noqa: S603
    except FileNotFoundError as error:
        raise ToolMissingError(name) from error
    if result.returncode != 0:
        raise ToolFailedError(name, result.stderr)
    return result.stdout


def clip_seconds(path: Path, ffprobe: str) -> float:
    command = [
        ffprobe,
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        str(path),
    ]
    result = run_tool(command, ffprobe)
    try:
        return float(result.strip())
    except ValueError as error:
        raise ClipLengthUnreadableError(path.name) from error


def load_font(size: int) -> Font:
    for name in FONTS:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def wrap(text: str, font: Font, max_width: float) -> str:
    lines: list[str] = []
    for word in text.split():
        candidate = f"{lines[-1]} {word}" if lines else word
        if lines and font.getlength(candidate) <= max_width:
            lines[-1] = candidate
        else:
            lines.append(word)
    return "\n".join(lines)


def draw_caption(text: str, font: Font, path: Path) -> tuple[int, int]:
    text = wrap(text, font, VIDEO_WIDTH * CAPTION_MAX_WIDTH)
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
