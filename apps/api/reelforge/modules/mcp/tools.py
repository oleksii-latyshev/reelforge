from collections.abc import Awaitable
from typing import Annotated, Any, Literal

from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from reelforge.modules.mcp.domain import INSTRUCTIONS, MAX_WAIT_SECONDS
from reelforge.modules.mcp.errors import McpError
from reelforge.modules.mcp.ports import ReelforgeApi
from reelforge.modules.mcp.service import JobWatcher

JobId = Annotated[str, Field(description="The job's id, as create_job or list_jobs returned it.")]

READ_ONLY = ToolAnnotations(read_only_hint=True, open_world_hint=False)
STARTS_WORK = ToolAnnotations(read_only_hint=False, open_world_hint=False)

CREATE_JOB = """\
Queue a new video for a topic and return the job, status `queued`.

The returned `id` is what every other tool takes. The video is not ready yet: call
wait_for_job next, then get_video.
"""
GET_JOB = """\
Return a job as it is now: `status`, every step and every scene.

`status` is queued, running, waiting (for the user to approve the script), done or
failed. Each step has its status, scenes done of scenes total, seconds, peak memory
and, if it failed, an `error` that says what to do.
Each scene has its number (from 1), narration and image prompt. `video` is set once the
job is done; use get_video for its path and URL.
"""
LIST_JOBS = """\
List recent jobs, newest first, each with id, topic, status, video and created_at.

Use it to find a job id; call get_job for a job's steps and scenes.
"""
RETRY_JOB = """\
Queue a failed job again; it resumes at the failed step and keeps finished steps.

Only a job with status `failed` can be retried. Read the failed step's `error` first and
fix what it names (for example, start Ollama), or the retry fails the same way. Returns
the job, now `queued`; call wait_for_job next.
"""
APPROVE_SCRIPT = """\
Approve the script of a job that waits at its Review step, so the job goes on.

Only a job with status `waiting` can be approved. Show the user the scenes (get_job)
and approve only when they agree. Returns the job, now `queued`; call wait_for_job next.
"""
REGENERATE_SCENE = """\
Redraw one scene of a finished job and rebuild the final video.

The job must be `done` or `failed` and have a script. The scene's keyframe and the files
made from it are redone, then the final video; other scenes are kept. Returns the job,
now `queued`; call wait_for_job next.
"""
WAIT_FOR_JOB = """\
Wait until a job is `done`, `failed` or `waiting`; or return it when time runs out.

Polls the job every few seconds. The result is the job (as get_job returns it) plus
`timed_out`: true if the job was still queued or running when the timeout passed, in
which case call wait_for_job again. On `done`, call get_video; on `failed`, read the
failed step's `error`; on `waiting`, show the user the script and call approve_script.
"""
GET_VIDEO = """\
Return where a finished job's MP4 is: `path` on this machine and `url` over HTTP.

Fails if the job is not `done`. `path` is the absolute path of final.mp4, or null if the
file is not on this machine (the API runs elsewhere, or REELFORGE_JOBS points at another
folder); `url` always works while the API runs.
"""


def build_server(api: ReelforgeApi, watcher: JobWatcher) -> MCPServer:
    server = MCPServer("reelforge", instructions=INSTRUCTIONS)
    add_job_tools(server, api)
    add_queue_tools(server, api)
    add_waiting_tools(server, watcher)
    return server


def add_job_tools(server: MCPServer, api: ReelforgeApi) -> None:
    @server.tool(description=CREATE_JOB, annotations=STARTS_WORK)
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
        return await answered(api.create_job(topic, voice))

    @server.tool(description=GET_JOB, annotations=READ_ONLY)
    async def get_job(job_id: JobId) -> dict[str, Any]:
        return await answered(api.get_job(job_id))

    @server.tool(description=LIST_JOBS, annotations=READ_ONLY)
    async def list_jobs(
        limit: Annotated[
            int, Field(ge=1, le=100, description="How many jobs to return, newest first.")
        ] = 20,
    ) -> dict[str, Any]:
        return {"jobs": await answered(api.list_jobs(limit))}


def add_queue_tools(server: MCPServer, api: ReelforgeApi) -> None:
    @server.tool(description=RETRY_JOB, annotations=STARTS_WORK)
    async def retry_job(job_id: JobId) -> dict[str, Any]:
        return await answered(api.retry_job(job_id))

    @server.tool(description=APPROVE_SCRIPT, annotations=STARTS_WORK)
    async def approve_script(job_id: JobId) -> dict[str, Any]:
        return await answered(api.approve_script(job_id))

    @server.tool(description=REGENERATE_SCENE, annotations=STARTS_WORK)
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
        return await answered(api.regenerate_scene(job_id, scene, image_prompt))


def add_waiting_tools(server: MCPServer, watcher: JobWatcher) -> None:
    @server.tool(description=WAIT_FOR_JOB, annotations=READ_ONLY)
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
        return await answered(watcher.wait_for_job(job_id, timeout_seconds))

    @server.tool(description=GET_VIDEO, annotations=READ_ONLY)
    async def get_video(job_id: JobId) -> dict[str, Any]:
        return await answered(watcher.get_video(job_id))


async def answered[T](call: Awaitable[T]) -> T:
    try:
        return await call
    except McpError as error:
        raise ToolError(str(error)) from error
