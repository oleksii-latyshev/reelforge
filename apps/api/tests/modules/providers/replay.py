import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

Recorded = Callable[[str, str], Any]
FAKE_KEY = "test-key-not-real"
PNG = b"\x89PNG fake keyframe"
MP4 = b"fake mp4 bytes"

FAL_REQUEST = "https://queue.fal.run/fal-ai/flux/requests/764cabcf-b745-4b3e-ae38-1200304cf45b"
REPLICATE_GET = "https://api.replicate.com/v1/predictions/gm3qorzdhgbfurvjtvhg6dckhu"


class Replay:
    def __init__(self, routes: dict[str, list[httpx.Response]]) -> None:
        self.routes = routes
        self.requests: list[httpx.Request] = []
        self.sleeps: list[float] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        queue = self.routes[f"{request.method} {request.url}"]
        return queue.pop(0) if len(queue) > 1 else queue[0]

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self))

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)

    def bodies(self, method: str) -> list[Any]:
        return [json.loads(r.content) for r in self.requests if r.method == method]


def ok(body: Any) -> httpx.Response:
    return httpx.Response(200, json=body)


def keyframe(tmp_path: Path) -> Path:
    path = tmp_path / "scene-01.png"
    path.write_bytes(PNG)
    return path
