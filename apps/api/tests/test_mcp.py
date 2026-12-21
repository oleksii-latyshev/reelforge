"""The MCP server, through the SDK's in-process client, against recorded HTTP API responses.

The responses in fixtures/api/ were recorded from the real API during an end-to-end run.
"""

import asyncio
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from mcp import Client
from mcp.types import TextContent

from reelforge.mcp import server as server_module
from reelforge.mcp.server import build_server

DONE = "49621d6cf48b"
FAILED = "fc37505e181b"
Routes = dict[tuple[str, str], httpx.Response]


class Api:
    """Answers each recorded (method, path) and keeps every request it got."""

    def __init__(self, routes: Routes) -> None:
        self.routes = routes
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        target = request.url.raw_path.decode()
        return self.routes.get((request.method, target), httpx.Response(404, json={"detail": "?"}))


def call(
    api: Callable[[httpx.Request], httpx.Response], tool: str, arguments: dict[str, Any], jobs: Path
) -> tuple[bool, Any]:
    """Call one tool; return whether it failed and its structured result or error text."""

    async def run() -> tuple[bool, Any]:
        transport = httpx.MockTransport(api)
        async with (
            httpx.AsyncClient(transport=transport, base_url="http://api.test") as http,
            Client(build_server(http, jobs)) as client,
        ):
            result = await client.call_tool(tool, arguments)
        if result.is_error:
            content = result.content[0]
            assert isinstance(content, TextContent)
            return True, content.text
        return False, result.structured_content

    return asyncio.run(run())


@pytest.fixture
def done(recorded: Callable[[str, str], Any]) -> dict[str, Any]:
    job: dict[str, Any] = recorded("api", "job-done")
    return job


@pytest.fixture
def failed(recorded: Callable[[str, str], Any]) -> dict[str, Any]:
    job: dict[str, Any] = recorded("api", "job-failed")
    return job


def test_every_tool_is_listed_with_a_description(tmp_path: Path) -> None:
    async def names() -> dict[str, str]:
        async with httpx.AsyncClient() as http, Client(build_server(http, tmp_path)) as client:
            tools = (await client.list_tools()).tools
        return {tool.name: tool.description or "" for tool in tools}

    tools = asyncio.run(names())

    assert set(tools) == {
        "create_job",
        "get_job",
        "list_jobs",
        "retry_job",
        "approve_script",
        "regenerate_scene",
        "wait_for_job",
        "get_video",
    }
    assert all(len(description) > 80 for description in tools.values())


def test_create_job_posts_the_topic_and_voice(tmp_path: Path, failed: dict[str, Any]) -> None:
    api = Api({("POST", "/api/jobs"): httpx.Response(201, json=failed)})

    error, job = call(api, "create_job", {"topic": "Octopuses", "voice": "elevenlabs"}, tmp_path)
    call(api, "create_job", {"topic": "Octopuses"}, tmp_path)

    assert not error
    assert job["id"] == FAILED
    assert json.loads(api.requests[0].content) == {
        "topic": "Octopuses",
        "providers": {"voice": "elevenlabs"},
    }
    assert json.loads(api.requests[1].content) == {"topic": "Octopuses"}


def test_get_and_list_return_what_the_api_answers(
    tmp_path: Path, done: dict[str, Any], recorded: Callable[[str, str], Any]
) -> None:
    jobs = recorded("api", "list")
    api = Api(
        {
            ("GET", f"/api/jobs/{DONE}"): httpx.Response(200, json=done),
            ("GET", "/api/jobs?limit=5"): httpx.Response(200, json=jobs),
        }
    )

    assert call(api, "get_job", {"job_id": DONE}, tmp_path) == (False, done)
    assert call(api, "list_jobs", {"limit": 5}, tmp_path) == (False, {"jobs": jobs})


def test_an_api_error_reaches_the_agent_as_its_detail(tmp_path: Path) -> None:
    detail = "This job has no script yet, so there is no scene to regenerate. Press Retry."
    api = Api(
        {
            ("POST", f"/api/jobs/{FAILED}/scenes/1/regenerate"): httpx.Response(
                409, json={"detail": detail}
            ),
        }
    )

    error, text = call(api, "regenerate_scene", {"job_id": FAILED, "scene": 1}, tmp_path)

    assert error
    assert f"Reelforge answered 409: {detail}" in text


def test_regenerate_and_retry_post_to_the_job(tmp_path: Path, done: dict[str, Any]) -> None:
    queued = {**done, "status": "queued", "video": None}
    api = Api(
        {
            ("POST", f"/api/jobs/{DONE}/scenes/2/regenerate"): httpx.Response(202, json=queued),
            ("POST", f"/api/jobs/{FAILED}/retry"): httpx.Response(202, json=queued),
        }
    )

    regenerated = call(
        api, "regenerate_scene", {"job_id": DONE, "scene": 2, "image_prompt": "a jar"}, tmp_path
    )
    call(api, "regenerate_scene", {"job_id": DONE, "scene": 2}, tmp_path)
    retried = call(api, "retry_job", {"job_id": FAILED}, tmp_path)

    assert regenerated == (False, queued)
    assert retried == (False, queued)
    assert json.loads(api.requests[0].content) == {"image_prompt": "a jar"}
    assert api.requests[1].content == b""


def test_approve_script_posts_the_review(tmp_path: Path, done: dict[str, Any]) -> None:
    queued = {**done, "status": "queued", "video": None}
    api = Api({("POST", f"/api/jobs/{DONE}/review"): httpx.Response(202, json=queued)})

    assert call(api, "approve_script", {"job_id": DONE}, tmp_path) == (False, queued)
    assert api.requests[0].content == b""


def test_a_scene_number_below_1_is_refused_before_the_api(tmp_path: Path) -> None:
    api = Api({})

    error, _ = call(api, "regenerate_scene", {"job_id": DONE, "scene": 0}, tmp_path)

    assert error
    assert api.requests == []


def test_wait_for_job_polls_until_the_job_finishes(
    tmp_path: Path, failed: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(server_module, "POLL_SECONDS", 0.01)
    answers = [{**failed, "status": "queued"}, {**failed, "status": "running"}, failed]

    def api(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=answers.pop(0))

    error, job = call(api, "wait_for_job", {"job_id": FAILED}, tmp_path)

    assert not error
    assert job == {**failed, "timed_out": False}
    assert answers == []


def test_wait_for_job_returns_the_job_when_time_runs_out(
    tmp_path: Path, done: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(server_module, "POLL_SECONDS", 0.01)
    running = {**done, "status": "running", "video": None}
    api = Api({("GET", f"/api/jobs/{DONE}"): httpx.Response(200, json=running)})

    error, job = call(api, "wait_for_job", {"job_id": DONE, "timeout_seconds": 0.05}, tmp_path)

    assert not error
    assert job == {**running, "timed_out": True}
    assert len(api.requests) >= 2


def test_get_video_gives_the_path_on_disk_and_the_url(tmp_path: Path, done: dict[str, Any]) -> None:
    api = Api({("GET", f"/api/jobs/{DONE}"): httpx.Response(200, json=done)})
    video = tmp_path / DONE / "assemble" / "final.mp4"

    _, elsewhere = call(api, "get_video", {"job_id": DONE}, tmp_path)
    video.parent.mkdir(parents=True)
    video.write_bytes(b"mp4")
    _, here = call(api, "get_video", {"job_id": DONE}, tmp_path)

    url = f"http://api.test/api/jobs/{DONE}/files/assemble/final.mp4"
    assert elsewhere == {"job_id": DONE, "path": None, "url": url}
    assert here == {"job_id": DONE, "path": str(video.resolve()), "url": url}


def test_get_video_says_why_there_is_no_video(tmp_path: Path, failed: dict[str, Any]) -> None:
    running = {**failed, "status": "running"}
    api = Api({("GET", f"/api/jobs/{FAILED}"): httpx.Response(200, json=failed)})
    still = Api({("GET", f"/api/jobs/{FAILED}"): httpx.Response(200, json=running)})

    assert "call retry_job" in call(api, "get_video", {"job_id": FAILED}, tmp_path)[1]
    assert "still running" in call(still, "get_video", {"job_id": FAILED}, tmp_path)[1]


def test_an_unreachable_api_says_how_to_start_it(tmp_path: Path) -> None:
    def refuse(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    error, text = call(refuse, "get_job", {"job_id": DONE}, tmp_path)

    assert error
    assert "is not reachable" in text
    assert "bun run start" in text
