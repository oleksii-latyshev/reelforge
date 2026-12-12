"""Resume and regeneration (docs/architecture/pipeline.md, Resume).

A step is finished when `metrics.json` records it `done` and all its outputs exist; the runner skips
finished steps without loading their model. Steps that run again redo only the scenes whose outputs
are missing, so regenerating a scene deletes that scene's outputs and lets the runner fill them in.
"""

from collections.abc import Callable
from pathlib import Path

from reelforge.pipeline.assemble import final_path
from reelforge.pipeline.depth import depth_path
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.manager import forget, status
from reelforge.pipeline.motion import motion_path
from reelforge.pipeline.script import read_script, script_path, write_script
from reelforge.pipeline.subtitles import subtitles_path
from reelforge.pipeline.voice import wav_path

# One file per scene, in the order the steps run.
SCENE_OUTPUTS: dict[str, Callable[[Path, int], Path]] = {
    "keyframes": keyframe_path,
    "depth": depth_path,
    "voice": wav_path,
    "subtitles": subtitles_path,
    "motion": motion_path,
}


class JobError(Exception):
    """The job folder cannot be resumed or regenerated; the message says why."""


def outputs(job_dir: Path, step: str) -> list[Path]:
    """Every file the step writes."""
    if step == "script":
        return [script_path(job_dir)]
    if step == "assemble":
        return [final_path(job_dir)]
    if not script_path(job_dir).exists():
        return []
    path = SCENE_OUTPUTS[step]
    return [path(job_dir, number) for number in range(1, len(read_script(job_dir).scenes) + 1)]


def finished(job_dir: Path, step: str) -> bool:
    files = outputs(job_dir, step)
    return status(job_dir, step) == "done" and bool(files) and all(f.exists() for f in files)


def topic(job_dir: Path) -> str:
    """The topic of a job whose script is written, to resume it without asking again."""
    if not script_path(job_dir).exists():
        raise JobError(f"{job_dir} has no script/script.json; pass the topic to start the job.")
    return read_script(job_dir).topic


def regenerate_scene(job_dir: Path, number: int, image_prompt: str | None = None) -> list[Path]:
    """Prepare scene `number` to be drawn again and delete its outputs and the final video.

    With a new `image_prompt` the script keeps the scene's seed; without one, or with the same
    prompt, the seed goes up by 1 so the next draw is a new variant. The steps from `keyframes` on
    count as pending again; the next run redoes only this scene and the final video. Returns the
    deleted files.
    """
    if not script_path(job_dir).exists():
        raise JobError(f"{job_dir} has no script/script.json, so it has no scenes yet.")
    script = read_script(job_dir)
    count = len(script.scenes)
    if not 1 <= number <= count:
        raise JobError(f"Scene {number} does not exist; the script has scenes 1 to {count}.")
    scene = script.scenes[number - 1]
    new_prompt = image_prompt.strip() if image_prompt is not None else ""
    if new_prompt and new_prompt != scene.image_prompt:
        scene.image_prompt = new_prompt
    else:
        scene.seed += 1
    write_script(script, job_dir)
    paths = [path(job_dir, number) for path in SCENE_OUTPUTS.values()] + [final_path(job_dir)]
    deleted = [path for path in paths if path.exists()]
    for path in deleted:
        path.unlink()
    forget(job_dir, [*SCENE_OUTPUTS, "assemble"])
    return deleted
