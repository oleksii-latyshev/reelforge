"""The MCP server: lets other agents start and follow Reelforge jobs over stdio.

It is a thin client of the HTTP API (docs/architecture/overview.md › MCP server) and imports
nothing from the pipeline or the queue, so it keeps working when their internals change.
"""

import argparse
import asyncio
import logging
import os
import time
from pathlib import Path
from typing import Annotated, Any, Literal

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

API_URL = "http://127.0.0.1:8000"
# Where `bun run start` keeps jobs: the API's default `jobs` folder, run from apps/api.
JOBS = Path(__file__).resolve().parents[3] / "jobs"
POLL_SECONDS = 5.0
MAX_WAIT_SECONDS = 3600

INSTRUCTIONS = """\
Reelforge turns a topic into a narrated vertical video (1080x1920 MP4) on the user's Mac with local
models. A job runs seven steps in order: script, keyframes, depth, voice, subtitles, motion,
assemble. One job takes several minutes, and jobs run one at a time in a queue.

Typical use: create_job, then wait_for_job until the status is `done` or `failed`, then get_video.
A failed job names the failed step and its `error`; fix the cause it states, then retry_job. A job
`waiting` has a Review step: read the script's scenes with get_job, and call approve_script when the
user agrees. To change one scene of a finished job, read its scenes with get_job and call
regenerate_scene.
"""

JobId = Annotated[str, Field(description="The job's id, as create_job or list_jobs returned it.")]


def build_server(api: httpx.AsyncClient, jobs: Path) -> MCPServer:
    """The MCP server for the API that `api` points at; `jobs` is that API's job folder on disk."""
    server = MCPServer("reelforge", instructions=INSTRUCTIONS)
    read_only = ToolAnnotations(read_only_hint=True, open_world_hint=False)
    starts_work = ToolAnnotations(read_only_hint=False, open_world_hint=False)

    async def call(method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        try:
            response = await api.request(method, path, json=body)
        except httpx.TransportError as error:
            raise ToolError(
                f"The Reelforge API at {api.base_url} is not reachable ({type(error).__name__}). "
                "Start it and the worker with `bun run start` in the Reelforge repository, "
                "or point REELFORGE_API_URL at where it runs."
            ) from error
        if response.is_error:
            try:
                body = response.json()
                detail = body["message"] if "message" in body else body["detail"]
            except (ValueError, KeyError, TypeError):
                detail = response.text or response.reason_phrase
            raise ToolError(f"Reelforge answered {response.status_code}: {detail}")
        return response.json()

    async def fetch_job(job_id: str) -> dict[str, Any]:
        job: dict[str, Any] = await call("GET", f"/api/jobs/{job_id}")
        return job

    @server.tool(annotations=starts_work)
    async def create_job(
        topic: Annotated[
            str,
            Field(description="What the video is about, 1-200 characters, e.g. 'Why cats purr'."),
        ],
        voice: Annotated[
            Literal["kokoro", "elevenlabs"] | None,
            Field(
                description="Narration voice: 'kokoro' (local, the default) or 'elevenlabs' "
                "(cloud free tier; needs ELEVENLABS_API_KEY set where the API runs)."
            ),
        ] = None,
    ) -> dict[str, Any]:
        """Queue a new video for a topic and return the job, status `queued`.

        The returned `id` is what every other tool takes. The video is not ready yet: call
        wait_for_job next, then get_video.
        """
        body: dict[str, Any] = {"topic": topic}
        if voice is not None:
            body["providers"] = {"voice": voice}
        job: dict[str, Any] = await call("POST", "/api/jobs", body)
        return job

    @server.tool(annotations=read_only)
    async def get_job(job_id: JobId) -> dict[str, Any]:
        """Return a job as it is now: `status`, every step and every scene.

        `status` is queued, running, waiting (for the user to approve the script), done or
        failed. Each step has its status, scenes done of scenes total, seconds, peak memory
        and, if it failed, an `error` that says what to do.
        Each scene has its number (from 1), narration and image prompt. `video` is set once the
        job is done; use get_video for its path and URL.
        """
        return await fetch_job(job_id)

    @server.tool(annotations=read_only)
    async def list_jobs(
        limit: Annotated[
            int, Field(ge=1, le=100, description="How many jobs to return, newest first.")
        ] = 20,
    ) -> dict[str, Any]:
        """List recent jobs, newest first, each with id, topic, status, video and created_at.

        Use it to find a job id; call get_job for a job's steps and scenes.
        """
        return {"jobs": await call("GET", f"/api/jobs?limit={limit}")}

    @server.tool(annotations=starts_work)
    async def retry_job(job_id: JobId) -> dict[str, Any]:
        """Queue a failed job again; it resumes at the failed step and keeps finished steps.

        Only a job with status `failed` can be retried. Read the failed step's `error` first and
        fix what it names (for example, start Ollama), or the retry fails the same way. Returns
        the job, now `queued`; call wait_for_job next.
        """
        job: dict[str, Any] = await call("POST", f"/api/jobs/{job_id}/retry")
        return job

    @server.tool(annotations=starts_work)
    async def approve_script(job_id: JobId) -> dict[str, Any]:
        """Approve the script of a job that waits at its Review step, so the job goes on.

        Only a job with status `waiting` can be approved. Show the user the scenes (get_job)
        and approve only when they agree. Returns the job, now `queued`; call wait_for_job next.
        """
        job: dict[str, Any] = await call("POST", f"/api/jobs/{job_id}/review")
        return job

    @server.tool(annotations=starts_work)
    async def regenerate_scene(
        job_id: JobId,
        scene: Annotated[
            int, Field(ge=1, description="The scene number, from 1, as get_job lists it.")
        ],
        image_prompt: Annotated[
            str | None,
            Field(
                description="A new image prompt for the scene, 1-1000 characters. Leave it out "
                "to keep the prompt and draw a new variant."
            ),
        ] = None,
    ) -> dict[str, Any]:
        """Redraw one scene of a finished job and rebuild the final video.

        The job must be `done` or `failed` and have a script. The scene's keyframe and the files
        made from it are redone, then the final video; other scenes are kept. Returns the job,
        now `queued`; call wait_for_job next.
        """
        body = None if image_prompt is None else {"image_prompt": image_prompt}
        job: dict[str, Any] = await call(
            "POST", f"/api/jobs/{job_id}/scenes/{scene}/regenerate", body
        )
        return job

    @server.tool(annotations=read_only)
    async def wait_for_job(
        job_id: JobId,
        timeout_seconds: Annotated[
            float,
            Field(
                ge=0,
                le=MAX_WAIT_SECONDS,
                description="How long to wait at most. A video usually takes 5 to 20 minutes.",
            ),
        ] = 600,
    ) -> dict[str, Any]:
        """Wait until a job is `done`, `failed` or `waiting`; or return it when time runs out.

        Polls the job every few seconds. The result is the job (as get_job returns it) plus
        `timed_out`: true if the job was still queued or running when the timeout passed, in
        which case call wait_for_job again. On `done`, call get_video; on `failed`, read the
        failed step's `error`; on `waiting`, show the user the script and call approve_script.
        """
        deadline = time.monotonic() + timeout_seconds
        while True:
            job = await fetch_job(job_id)
            finished = job["status"] in ("done", "failed", "waiting")
            remaining = deadline - time.monotonic()
            if finished or remaining <= 0:
                return {**job, "timed_out": not finished}
            await asyncio.sleep(min(POLL_SECONDS, remaining))

    @server.tool(annotations=read_only)
    async def get_video(job_id: JobId) -> dict[str, Any]:
        """Return where a finished job's MP4 is: `path` on this machine and `url` over HTTP.

        Fails if the job is not `done`. `path` is the absolute path of final.mp4, or null if the
        file is not on this machine (the API runs elsewhere, or REELFORGE_JOBS points at another
        folder); `url` always works while the API runs.
        """
        job = await fetch_job(job_id)
        if job["status"] == "failed":
            raise ToolError(
                "The job failed, so it has no video. Read the failed step's error, fix what it "
                "names, then call retry_job."
            )
        if job["status"] != "done" or not job["video"]:
            raise ToolError(f"The job is still {job['status']}. Call wait_for_job first.")
        file = (jobs / job_id / job["video"]).resolve()
        return {
            "job_id": job_id,
            "path": str(file) if file.is_file() else None,
            "url": str(api.base_url.join(f"/api/jobs/{job_id}/files/{job['video']}")),
        }

    return server


async def serve(api_url: str, jobs: Path) -> None:
    async with httpx.AsyncClient(base_url=api_url, timeout=30) as api:
        await build_server(api, jobs).run_stdio_async()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="Run the Reelforge MCP server on stdio; it drives the Reelforge HTTP API."
    )
    parser.add_argument(
        "--api-url",
        default=os.environ.get("REELFORGE_API_URL", API_URL),
        help=f"the API's base URL (default: $REELFORGE_API_URL or {API_URL})",
    )
    parser.add_argument(
        "--jobs",
        type=Path,
        default=Path(os.environ.get("REELFORGE_JOBS", JOBS)),
        help="the API's job folder, to report video paths (default: $REELFORGE_JOBS or "
        "apps/api/jobs)",
    )
    args = parser.parse_args(argv)
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one INFO line per poll otherwise
    asyncio.run(serve(args.api_url, args.jobs))
