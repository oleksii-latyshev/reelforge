import tempfile
from pathlib import Path

from reelforge.modules.steps.domain.layout import final_path, scene_files
from reelforge.modules.steps.domain.requests import AssembleRequest
from reelforge.modules.steps.domain.subtitles import Caption, scene_captions
from reelforge.modules.steps.domain.video import FONT_SIZE, Overlay, build_command, caption_overlay
from reelforge.modules.steps.errors import AssembleInputsMissingError
from reelforge.modules.steps.infra.documents import read_script, read_subtitles
from reelforge.modules.steps.infra.files import atomic_path, wav_seconds
from reelforge.modules.steps.infra.media import clip_seconds, draw_caption, load_font, run_tool

type SceneFiles = tuple[Path, Path, Path]


def collect_captions(files: list[SceneFiles], ffprobe: str) -> list[Caption]:
    captions: list[Caption] = []
    offset = 0.0
    for clip, wav, subtitles_file in files:
        length = max(clip_seconds(clip, ffprobe), wav_seconds(wav))
        words = read_subtitles(subtitles_file).words
        captions += scene_captions(words, offset, length)
        offset += length
    return captions


def draw_overlays(captions: list[Caption], scratch: Path) -> list[Overlay]:
    font = load_font(FONT_SIZE)
    overlays = []
    for n, caption in enumerate(captions, start=1):
        png = scratch / f"caption-{n:03d}.png"
        size = draw_caption(caption.text, font, png)
        overlays.append(caption_overlay(png, size, caption))
    return overlays


def run_assemble(request: AssembleRequest) -> Path:
    count = len(read_script(request.script).scenes)
    files = [
        scene_files(request.clips, request.voice, request.subtitles, n) for n in range(1, count + 1)
    ]
    missing = [f"{path.parent.name}/{path.name}" for f in files for path in f if not path.exists()]
    if missing:
        raise AssembleInputsMissingError(missing)
    captions = collect_captions(files, request.ffprobe)
    output = final_path(request.folder)
    with (
        atomic_path(output) as temporary,
        tempfile.TemporaryDirectory(dir=output.parent) as scratch,
    ):
        overlays = draw_overlays(captions, Path(scratch))
        clip_files = [clip for clip, _, _ in files]
        wavs = [wav for _, wav, _ in files]
        command = build_command(clip_files, wavs, overlays, temporary)
        run_tool([request.ffmpeg, *command], request.ffmpeg)
    return output
