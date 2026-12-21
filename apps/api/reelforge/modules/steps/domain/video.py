from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from reelforge.modules.steps.domain.subtitles import Caption

VIDEO_WIDTH = 1080
VIDEO_HEIGHT = 1920
FPS = 30
CAPTION_CENTER = 0.7
CAPTION_MAX_WIDTH = 0.88
FONT_SIZE = 84
STROKE = 7
FONTS = ("Arial Bold.ttf", "DejaVuSans-Bold.ttf")
QUIET = ["-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
MAPPING = ["-map", "[video]", "-map", "[audio]"]
ENCODING = (
    f"-c:v libx264 -preset medium -crf 20 -r {FPS} -c:a aac -b:a 160k -movflags +faststart -f mp4"
).split()


@dataclass(frozen=True)
class Overlay:
    png: Path
    x: int
    y: int
    caption: Caption


def caption_overlay(png: Path, size: tuple[int, int], caption: Caption) -> Overlay:
    width, height = size
    return Overlay(
        png,
        (VIDEO_WIDTH - width) // 2,
        round(VIDEO_HEIGHT * CAPTION_CENTER - height / 2),
        caption,
    )


def build_command(
    clips: Sequence[Path],
    wavs: Sequence[Path],
    overlays: Sequence[Overlay],
    output: Path,
) -> list[str]:
    count = len(clips)
    graph = [
        f"[{n}:v]scale={VIDEO_WIDTH}:{VIDEO_HEIGHT}:force_original_aspect_ratio=decrease,"
        f"pad={VIDEO_WIDTH}:{VIDEO_HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={FPS}[v{n}];"
        f"[{count + n}:a]aformat=sample_rates=48000:channel_layouts=stereo[a{n}]"
        for n in range(count)
    ]
    segments = "".join(f"[v{n}][a{n}]" for n in range(count))
    graph.append(f"{segments}concat=n={count}:v=1:a=1[c0][audio]")
    for n, overlay in enumerate(overlays):
        graph.append(
            f"[c{n}][{2 * count + n}:v]overlay=x={overlay.x}:y={overlay.y}"
            f":enable='gte(t,{overlay.caption.start:.3f})*lt(t,{overlay.caption.end:.3f})'"
            f"[c{n + 1}]"
        )
    graph.append(f"[c{len(overlays)}]format=yuv420p[video]")
    inputs = [arg for path in [*clips, *wavs] for arg in ("-i", str(path))]
    inputs += [arg for overlay in overlays for arg in ("-i", str(overlay.png))]
    return [
        *QUIET,
        *inputs,
        "-filter_complex",
        ";".join(graph),
        *MAPPING,
        *ENCODING,
        str(output),
    ]
