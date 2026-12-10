"""fal and Replicate adapters replayed on recorded responses: no network, no key."""

import base64
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.providers.cloud.fal import FalImages, FalMotion, FalQueue
from reelforge.providers.cloud.jobs import Backoff
from reelforge.providers.cloud.replicate import ReplicateImages, ReplicateMotion, ReplicateRunner
from reelforge.providers.image import ImageError, ImageRequest
from reelforge.providers.motion import MotionError

Recorded = Callable[[str, str], Any]
FAKE_KEY = "test-key-not-real"
PNG = b"\x89PNG fake keyframe"
MP4 = b"fake mp4 bytes"

FAL_REQUEST = "https://queue.fal.run/fal-ai/flux/requests/764cabcf-b745-4b3e-ae38-1200304cf45b"
REPLICATE_GET = "https://api.replicate.com/v1/predictions/gm3qorzdhgbfurvjtvhg6dckhu"


class Replay:
    """An `httpx` transport answering each `METHOD url` with queued responses, in order."""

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


# fal


def fal_routes(recorded: Recorded, model: str, result: str, media: str) -> dict[str, Any]:
    return {
        f"POST https://queue.fal.run/{model}": [ok(recorded("fal", "submit"))],
        f"GET {FAL_REQUEST}/status": [
            ok(recorded("fal", "status-in-queue")),
            ok(recorded("fal", "status-in-progress")),
            ok(recorded("fal", "status-completed")),
        ],
        f"GET {FAL_REQUEST}": [ok(recorded("fal", result))],
        f"GET {media}": [httpx.Response(200, content=PNG if media.endswith(".png") else MP4)],
    }


def fal_queue(replay: Replay) -> FalQueue:
    return FalQueue(
        FAKE_KEY, replay.client(), replay.sleep, Backoff(initial=1, factor=2, maximum=3)
    )


def test_fal_images_submit_poll_and_download(recorded: Recorded) -> None:
    media = "https://v3.fal.media/files/rabbit/abc123.png"
    replay = Replay(fal_routes(recorded, "fal-ai/flux/schnell", "result-flux-schnell", media))

    images = list(FalImages(fal_queue(replay)).draw([ImageRequest("a reef", 43)], 576, 1024))

    assert images == [PNG]
    assert replay.bodies("POST") == [
        {
            "prompt": "a reef",
            "seed": 43,
            "image_size": {"width": 576, "height": 1024},
            "num_images": 1,
            "output_format": "png",
        }
    ]
    assert replay.requests[0].headers["Authorization"] == f"Key {FAKE_KEY}"
    # Two polls still running, with growing delays; the media download carries no key.
    assert replay.sleeps == [1, 2]
    assert "Authorization" not in replay.requests[-1].headers


@pytest.mark.parametrize(
    ("model", "endpoint", "result", "media", "fields"),
    [
        (
            "kling",
            "fal-ai/kling-video/o3/standard/image-to-video",
            "result-kling",
            "https://v3b.fal.media/files/b/0a8d0278/pgIO9yOXTFCTetKBsqDwX_output.mp4",
            {"duration": "7"},
        ),
        (
            "veo",
            "fal-ai/veo3/fast/image-to-video",
            "result-veo",
            "https://storage.googleapis.com/falserverless/example_outputs/veo3-i2v-output.mp4",
            {"duration": "8s", "aspect_ratio": "9:16", "resolution": "720p"},
        ),
    ],
)
def test_fal_motion_renders_a_clip(
    recorded: Recorded,
    tmp_path: Path,
    model: Any,
    endpoint: str,
    result: str,
    media: str,
    fields: dict[str, str],
) -> None:
    replay = Replay(fal_routes(recorded, endpoint, result, media))
    output = tmp_path / "clip.mp4"

    FalMotion(fal_queue(replay), model).render(
        keyframe(tmp_path), tmp_path / "depth.png", "pan_left", 6.2, output
    )

    assert output.read_bytes() == MP4
    body = replay.bodies("POST")[0]
    assert body["image_url"] == "data:image/png;base64," + base64.b64encode(PNG).decode()
    assert "pan to the left" in body["prompt"]
    assert body["generate_audio"] is False
    assert fields.items() <= body.items()


def test_fal_motion_refuses_a_scene_longer_than_the_model_allows(tmp_path: Path) -> None:
    replay = Replay({})

    with pytest.raises(MotionError, match="at most 8 s"):
        FalMotion(fal_queue(replay), "veo").render(
            keyframe(tmp_path), tmp_path / "depth.png", "push_in", 9.5, tmp_path / "clip.mp4"
        )
    assert replay.requests == []


def test_fal_retries_transient_http_errors(recorded: Recorded) -> None:
    media = "https://v3.fal.media/files/rabbit/abc123.png"
    routes = fal_routes(recorded, "fal-ai/flux/schnell", "result-flux-schnell", media)
    routes["POST https://queue.fal.run/fal-ai/flux/schnell"].insert(
        0, httpx.Response(503, json=recorded("fal", "error-503"))
    )
    replay = Replay(routes)

    assert list(FalImages(fal_queue(replay)).draw([ImageRequest("a reef", 1)], 576, 1024)) == [PNG]
    assert len(replay.bodies("POST")) == 2


def test_fal_reports_validation_errors_without_retrying(recorded: Recorded) -> None:
    replay = Replay(
        {
            "POST https://queue.fal.run/fal-ai/flux/schnell": [
                httpx.Response(422, json=recorded("fal", "error-422"))
            ]
        }
    )

    with pytest.raises(ImageError, match="Field 'prompt' is required"):
        list(FalImages(fal_queue(replay)).draw([ImageRequest("", 1)], 576, 1024))
    assert len(replay.requests) == 1


def test_fal_resubmits_after_a_transient_generation_failure(recorded: Recorded) -> None:
    media = "https://v3.fal.media/files/rabbit/abc123.png"
    routes = fal_routes(recorded, "fal-ai/flux/schnell", "result-flux-schnell", media)
    routes[f"GET {FAL_REQUEST}/status"] = [
        ok(recorded("fal", "status-failed-transient")),
        ok(recorded("fal", "status-completed")),
    ]
    replay = Replay(routes)

    assert list(FalImages(fal_queue(replay)).draw([ImageRequest("a reef", 1)], 576, 1024)) == [PNG]
    assert len(replay.bodies("POST")) == 2


def test_fal_fails_on_a_permanent_generation_failure(recorded: Recorded) -> None:
    routes = fal_routes(recorded, "fal-ai/flux/schnell", "result-flux-schnell", "https://x/y.png")
    routes[f"GET {FAL_REQUEST}/status"] = [ok(recorded("fal", "status-failed-permanent"))]
    replay = Replay(routes)

    with pytest.raises(ImageError, match="content_policy_violation"):
        list(FalImages(fal_queue(replay)).draw([ImageRequest("a reef", 1)], 576, 1024))
    assert len(replay.bodies("POST")) == 1


def test_fal_gives_up_after_the_timeout(recorded: Recorded) -> None:
    routes = fal_routes(recorded, "fal-ai/flux/schnell", "result-flux-schnell", "https://x/y.png")
    routes[f"GET {FAL_REQUEST}/status"] = [ok(recorded("fal", "status-in-progress"))]
    replay = Replay(routes)
    queue = FalQueue(FAKE_KEY, replay.client(), replay.sleep, Backoff(initial=5, timeout=20))

    with pytest.raises(ImageError, match="gave up"):
        list(FalImages(queue).draw([ImageRequest("a reef", 1)], 576, 1024))


# Replicate


def replicate_routes(recorded: Recorded, model: str, done: str, media: str) -> dict[str, Any]:
    return {
        f"POST https://api.replicate.com/v1/models/{model}/predictions": [
            httpx.Response(201, json=recorded("replicate", "prediction-starting"))
        ],
        f"GET {REPLICATE_GET}": [
            ok(recorded("replicate", "prediction-processing")),
            ok(recorded("replicate", done)),
        ],
        f"GET {media}": [httpx.Response(200, content=PNG if media.endswith(".png") else MP4)],
    }


def runner(replay: Replay) -> ReplicateRunner:
    return ReplicateRunner(FAKE_KEY, replay.client(), replay.sleep, Backoff(initial=1, factor=2))


def test_replicate_images_create_poll_and_download(recorded: Recorded) -> None:
    media = "https://replicate.delivery/yhqm/gm3qorzdhgbfurvjtvhg6dckhu/out-0.png"
    replay = Replay(
        replicate_routes(
            recorded, "black-forest-labs/flux-schnell", "prediction-succeeded-flux", media
        )
    )

    images = list(ReplicateImages(runner(replay)).draw([ImageRequest("a reef", 7)], 576, 1024))

    assert images == [PNG]
    assert replay.bodies("POST") == [
        {
            "input": {
                "prompt": "a reef",
                "seed": 7,
                "aspect_ratio": "9:16",
                "num_outputs": 1,
                "output_format": "png",
            }
        }
    ]
    assert all(r.headers["Authorization"] == f"Bearer {FAKE_KEY}" for r in replay.requests)
    assert replay.sleeps == [1]


def test_replicate_motion_renders_a_kling_clip(recorded: Recorded, tmp_path: Path) -> None:
    media = "https://replicate.delivery/xezq/gm3qorzdhgbfurvjtvhg6dckhu/tmp.mp4"
    replay = Replay(
        replicate_routes(recorded, "kwaivgi/kling-v2.6", "prediction-succeeded-kling", media)
    )
    output = tmp_path / "clip.mp4"

    ReplicateMotion(runner(replay)).render(
        keyframe(tmp_path), tmp_path / "depth.png", "push_in", 5.4, output
    )

    assert output.read_bytes() == MP4
    inputs = replay.bodies("POST")[0]["input"]
    assert inputs["duration"] == 10
    assert inputs["start_image"].startswith("data:image/png;base64,")
    assert "push-in" in inputs["prompt"]


def test_replicate_retries_rate_limits(recorded: Recorded) -> None:
    media = "https://replicate.delivery/yhqm/gm3qorzdhgbfurvjtvhg6dckhu/out-0.png"
    routes = replicate_routes(
        recorded, "black-forest-labs/flux-schnell", "prediction-succeeded-flux", media
    )
    routes[
        "POST https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions"
    ].insert(0, httpx.Response(429, json=recorded("replicate", "error-429")))
    replay = Replay(routes)

    assert list(ReplicateImages(runner(replay)).draw([ImageRequest("a", 1)], 576, 1024)) == [PNG]
    assert len(replay.bodies("POST")) == 2


@pytest.mark.parametrize(
    ("done", "posts"), [("prediction-failed-transient", 4), ("prediction-failed-permanent", 1)]
)
def test_replicate_maps_failed_predictions(recorded: Recorded, done: str, posts: int) -> None:
    replay = Replay(
        replicate_routes(recorded, "black-forest-labs/flux-schnell", done, "https://x/y.png")
    )

    with pytest.raises(ImageError, match="Replicate black-forest-labs/flux-schnell: E"):
        list(ReplicateImages(runner(replay)).draw([ImageRequest("a", 1)], 576, 1024))
    # Transient failures are resubmitted until the attempts run out; permanent ones never.
    assert len(replay.bodies("POST")) == posts


def test_replicate_reports_auth_errors_without_retrying() -> None:
    url = "https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions"
    replay = Replay({f"POST {url}": [httpx.Response(401, json={"detail": "Invalid token."})]})

    with pytest.raises(ImageError, match="401 .*Invalid token"):
        list(ReplicateImages(runner(replay)).draw([ImageRequest("a", 1)], 576, 1024))
    assert len(replay.requests) == 1


def test_tests_cannot_reach_the_network() -> None:
    with pytest.raises(RuntimeError, match="must not open network"):
        httpx.get("https://queue.fal.run/fal-ai/flux/schnell")
