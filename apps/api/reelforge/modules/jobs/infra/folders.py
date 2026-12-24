from collections.abc import Iterable
from pathlib import Path

from pydantic import ValidationError

from reelforge.modules.jobs.domain import Scene
from reelforge.modules.jobs.errors import JobMetricsUnavailableError, JobScriptUnavailableError
from reelforge.modules.steps import Script, keyframe_path, read_script, script_path
from reelforge.modules.workflows import (
    JobError,
    Workflow,
    approve,
    first_folder,
    regenerate_scene,
    start_over,
    video_file,
)

MILLISECOND_NS = 1_000_000


class JobFolderScenes:
    def __init__(self, job_dir: Path, workflow: Workflow) -> None:
        self._job_dir = job_dir
        self._script_dir = first_folder(workflow, "script", job_dir)
        self._keyframes_dir = first_folder(workflow, "keyframes", job_dir)
        final = video_file(workflow, job_dir)
        self.video = final.relative_to(job_dir).as_posix() if final else None
        self._stamp: int | None = None
        self._script: Script | None = None

    def read(self) -> list[Scene]:
        self._refresh_script()
        if self._script is None:
            return []
        return [
            self._scene(number, scene.narration, scene.image_prompt)
            for number, scene in enumerate(self._script.scenes, start=1)
        ]

    def _refresh_script(self) -> None:
        self._script, self._stamp = self._read_script()

    def _read_script(self) -> tuple[Script | None, int | None]:
        if self._script_dir is None:
            return None, None
        try:
            stamp = script_path(self._script_dir).stat().st_mtime_ns
            if stamp == self._stamp:
                return self._script, self._stamp
            return read_script(self._script_dir), stamp
        except (OSError, ValidationError):
            return None, None

    def _scene(self, number: int, narration: str, image_prompt: str) -> Scene:
        path = None if self._keyframes_dir is None else keyframe_path(self._keyframes_dir, number)
        try:
            version = None if path is None else path.stat().st_mtime_ns // MILLISECOND_NS
        except OSError:
            version = None
        keyframe = (
            path.relative_to(self._job_dir).as_posix()
            if path is not None and version is not None
            else None
        )
        return Scene(
            number=number,
            narration=narration,
            image_prompt=image_prompt,
            keyframe=keyframe,
            keyframe_version=version,
        )


class JobFolders:
    def __init__(self, jobs: Path) -> None:
        self._jobs = jobs

    def open(self, job_id: str, workflow: Workflow) -> JobFolderScenes:
        return JobFolderScenes(self._jobs / job_id, workflow)

    def approve(self, job_id: str) -> None:
        approve(self._jobs / job_id)

    def regenerate_scene(self, job_id: str, number: int, image_prompt: str | None) -> None:
        try:
            regenerate_scene(self._jobs / job_id, number, image_prompt)
        except JobError as error:
            raise JobScriptUnavailableError(str(error)) from error

    def start_over(self, job_id: str, node_ids: Iterable[str]) -> None:
        try:
            start_over(self._jobs / job_id, node_ids)
        except JobError as error:
            raise JobMetricsUnavailableError(str(error)) from error

    def resolve_file(self, job_id: str, path: str) -> Path | None:
        root = (self._jobs / job_id).resolve()
        try:
            file = (root / path).resolve()
        except (OSError, ValueError):
            return None
        return file if file.is_relative_to(root) and file.is_file() else None
