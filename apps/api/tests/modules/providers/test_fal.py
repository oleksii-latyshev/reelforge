import base64
from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.modules.providers.domain.media import ClipRequest, ImageRequest
from reelforge.modules.providers.errors import ImageError, MotionError
from reelforge.modules.providers.infra.cloud.fal import FalImages, FalMotion, FalQueue
from reelforge.modules.providers.infra.cloud.polling import Backoff, Retries
from tests.modules.providers.replay import (
    FAKE_KEY,
    FAL_REQUEST,
    MP4,
    PNG,
    Recorded,
    Replay,
    keyframe,
    ok,
)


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
        FAKE_KEY,
        replay.client(),
        Retries(replay.sleep, Backoff(initial=1, factor=2, maximum=3)),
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
        ClipRequest(keyframe(tmp_path), tmp_path / "depth.png", "pan_left", 6.2, output)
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
            ClipRequest(
                keyframe(tmp_path), tmp_path / "depth.png", "push_in", 9.5, tmp_path / "clip.mp4"
            )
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
    queue = FalQueue(
        FAKE_KEY, replay.client(), Retries(replay.sleep, Backoff(initial=5, timeout=20))
    )

    with pytest.raises(ImageError, match="gave up"):
        list(FalImages(queue).draw([ImageRequest("a reef", 1)], 576, 1024))
