"""fal queue adapters: Flux schnell keyframes, Kling and Veo clips. Status: Ready to connect.

Written from the fal Queue API (https://fal.ai/docs/model-endpoints/queue), its error reference
(https://fal.ai/docs/documentation/model-apis/errors.md, .../request-errors.md) and each model's
API page; tested on recorded responses only, never called with a key (AGENTS.md, $0 invariant).
"""

import math
import time
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any, Literal

import httpx

from reelforge.providers.cloud.jobs import (
    Backoff,
    CloudError,
    Sleep,
    data_uri,
    motion_prompt,
    poll,
    request,
    retry,
)
from reelforge.providers.image import ImageError, ImageRequest
from reelforge.providers.motion import CameraMove, MotionError

QUEUE = "https://queue.fal.run"
FLUX_SCHNELL = "fal-ai/flux/schnell"
KLING = "fal-ai/kling-video/o3/standard/image-to-video"
VEO = "fal-ai/veo3/fast/image-to-video"
VEO_SECONDS = (4, 6, 8)
KLING_SECONDS = range(3, 16)

# `error_type` values the error reference marks as possibly retryable; any other is permanent.
TRANSIENT_ERRORS = {
    "internal_server_error",
    "downstream_service_error",
    "downstream_service_unavailable",
    "generation_timeout",
    "request_timeout",
    "startup_timeout",
    "runner_scheduling_failure",
    "runner_connection_timeout",
    "runner_disconnected",
    "runner_connection_refused",
    "runner_connection_error",
    "runner_incomplete_response",
    "runner_server_error",
    "internal_error",
}


class FalQueue:
    """Submit a request to a fal model, poll its status with backoff and return its result."""

    def __init__(
        self,
        key: str,
        client: httpx.Client | None = None,
        sleep: Sleep = time.sleep,
        backoff: Backoff | None = None,
    ) -> None:
        self.auth = {"Authorization": f"Key {key}"}
        self.client = client or httpx.Client(timeout=60)
        self.sleep = sleep
        self.backoff = backoff or Backoff()

    def _call(self, method: str, url: str, **kwargs: Any) -> Any:
        return request(
            self.client, method, url, sleep=self.sleep, backoff=self.backoff, **kwargs
        ).json()

    def run(self, model: str, arguments: dict[str, Any]) -> Any:
        return retry(
            lambda: self._run_once(model, arguments), sleep=self.sleep, backoff=self.backoff
        )

    def _run_once(self, model: str, arguments: dict[str, Any]) -> Any:
        submitted = self._call("POST", f"{QUEUE}/{model}", json=arguments, headers=self.auth)
        # The queue returns the URLs to use; they name the app, not the full endpoint path.
        status_url, response_url = submitted["status_url"], submitted["response_url"]

        def check() -> bool | None:
            status = self._call("GET", status_url, headers=self.auth)
            if status["status"] != "COMPLETED":
                return None
            if status.get("error"):
                error_type = status.get("error_type", "")
                raise CloudError(
                    f"fal {model}: {status['error']} ({error_type})",
                    transient=error_type in TRANSIENT_ERRORS,
                )
            return True

        poll(check, sleep=self.sleep, backoff=self.backoff)
        return self._call("GET", response_url, headers=self.auth)

    def download(self, url: str) -> bytes:
        # fal media URLs are public and expire; the key is never sent to the CDN.
        return request(self.client, "GET", url, sleep=self.sleep, backoff=self.backoff).content


class FalImages:
    """`ImageProvider` drawing keyframes with FLUX.1 schnell on fal."""

    def __init__(self, queue: FalQueue) -> None:
        self.queue = queue

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        for item in requests:
            arguments = {
                "prompt": item.prompt,
                "seed": item.seed,
                "image_size": {"width": width, "height": height},
                "num_images": 1,
                "output_format": "png",
            }
            try:
                result = self.queue.run(FLUX_SCHNELL, arguments)
                yield self.queue.download(result["images"][0]["url"])
            except CloudError as error:
                raise ImageError(str(error)) from error

    def unload(self) -> None:
        """Nothing is held in memory; the model runs on fal."""


class FalMotion:
    """`MotionProvider` animating a keyframe with Kling O3 or Veo 3 Fast on fal.

    The depth map is not used: the video model moves the camera itself. A clip is rounded up to
    the nearest duration the model accepts, so it can run a little longer than `seconds`.
    """

    def __init__(self, queue: FalQueue, model: Literal["kling", "veo"]) -> None:
        self.queue = queue
        self.model = model

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        allowed = KLING_SECONDS if self.model == "kling" else VEO_SECONDS
        duration = next((d for d in allowed if d >= math.ceil(seconds)), None)
        if duration is None:
            raise MotionError(
                f"{self.model} on fal renders at most {max(allowed)} s; this scene needs "
                f"{seconds:.1f} s."
            )
        arguments: dict[str, Any] = {
            "prompt": motion_prompt(move),
            "image_url": data_uri(keyframe, "image/png"),
            "generate_audio": False,
        }
        if self.model == "kling":
            endpoint = KLING
            arguments["duration"] = str(duration)
        else:
            endpoint = VEO
            arguments |= {"duration": f"{duration}s", "aspect_ratio": "9:16", "resolution": "720p"}
        try:
            result = self.queue.run(endpoint, arguments)
            output.write_bytes(self.queue.download(result["video"]["url"]))
        except CloudError as error:
            raise MotionError(str(error)) from error
