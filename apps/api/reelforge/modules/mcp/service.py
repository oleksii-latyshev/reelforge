import asyncio
import time
from pathlib import Path

from reelforge.modules.mcp.domain import Job, is_finished, video_of
from reelforge.modules.mcp.errors import JobFailedError, JobNotDoneError
from reelforge.modules.mcp.ports import ReelforgeApi
from reelforge.shared import JsonValue

POLL_SECONDS = 5.0


class JobWatcher:
    def __init__(self, api: ReelforgeApi, jobs: Path, poll_seconds: float = POLL_SECONDS) -> None:
        self._api = api
        self._jobs = jobs
        self._poll_seconds = poll_seconds

    async def wait_for_job(self, job_id: str, timeout_seconds: float) -> Job:
        deadline = time.monotonic() + timeout_seconds
        while True:
            job = await self._api.get_job(job_id)
            finished = is_finished(job)
            remaining = deadline - time.monotonic()
            if finished or remaining <= 0:
                return {**job, "timed_out": not finished}
            await asyncio.sleep(min(self._poll_seconds, remaining))

    async def get_video(self, job_id: str) -> dict[str, JsonValue]:
        job = await self._api.get_job(job_id)
        if job["status"] == "failed":
            raise JobFailedError
        video = video_of(job)
        if job["status"] != "done" or video is None:
            raise JobNotDoneError(job["status"])
        file = (self._jobs / job_id / video).resolve()
        return {
            "job_id": job_id,
            "path": str(file) if file.is_file() else None,
            "url": self._api.video_url(job_id, video),
        }
