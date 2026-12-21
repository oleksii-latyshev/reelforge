from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.modules.providers.domain.media import ClipRequest, ImageRequest
from reelforge.modules.providers.errors import ImageError
from reelforge.modules.providers.infra.cloud.polling import Backoff, Retries
from reelforge.modules.providers.infra.cloud.replicate import (
    ReplicateImages,
    ReplicateMotion,
    ReplicateRunner,
)
from tests.modules.providers.replay import (
    FAKE_KEY,
    MP4,
    PNG,
    REPLICATE_GET,
    Recorded,
    Replay,
    keyframe,
    ok,
)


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
    return ReplicateRunner(
        FAKE_KEY, replay.client(), Retries(replay.sleep, Backoff(initial=1, factor=2))
    )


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
        ClipRequest(keyframe(tmp_path), tmp_path / "depth.png", "push_in", 5.4, output)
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
