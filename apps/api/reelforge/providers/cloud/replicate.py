"""Replicate adapters: FLUX.1 schnell keyframes and Kling clips. Status: Ready to connect.

Written from the Replicate HTTP API reference (https://replicate.com/docs/reference/http), the
prediction lifecycle (https://replicate.com/docs/topics/predictions/lifecycle), the error codes
(https://replicate.com/docs/reference/error-codes) and each model's `llms.txt`; tested on recorded
responses only, never called with a key (AGENTS.md, $0 invariant).
"""

import math
import time
from collections.abc import Iterator, Sequence
from pathlib import Path
from typing import Any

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

API = "https://api.replicate.com/v1"
FLUX_SCHNELL = "black-forest-labs/flux-schnell"
KLING = "kwaivgi/kling-v2.6"
KLING_SECONDS = (5, 10)
# Error codes the error reference says to retry: unknown error, timeout starting the prediction.
TRANSIENT_CODES = ("E1000", "E6716")


class ReplicateRunner:
    """Create a prediction on an official model, poll it with backoff and return its output."""

    def __init__(
        self,
        token: str,
        client: httpx.Client | None = None,
        sleep: Sleep = time.sleep,
        backoff: Backoff | None = None,
    ) -> None:
        self.auth = {"Authorization": f"Bearer {token}"}
        self.client = client or httpx.Client(timeout=60)
        self.sleep = sleep
        self.backoff = backoff or Backoff()

    def _call(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        return request(
            self.client,
            method,
            url,
            sleep=self.sleep,
            backoff=self.backoff,
            headers=self.auth,
            **kwargs,
        )

    def run(self, model: str, inputs: dict[str, Any]) -> Any:
        return retry(lambda: self._run_once(model, inputs), sleep=self.sleep, backoff=self.backoff)

    def _run_once(self, model: str, inputs: dict[str, Any]) -> Any:
        created = self._call("POST", f"{API}/models/{model}/predictions", json={"input": inputs})
        url = created.json()["urls"]["get"]

        def check() -> list[Any] | None:
            prediction = self._call("GET", url).json()
            status = prediction["status"]
            if status in ("starting", "processing"):
                return None
            if status == "succeeded":
                return [prediction["output"]]
            error = str(prediction.get("error") or status)
            raise CloudError(
                f"Replicate {model}: {error}",
                # `aborted`: the deadline passed before it started, so nothing ran.
                transient=status == "aborted" or any(code in error for code in TRANSIENT_CODES),
            )

        return poll(check, sleep=self.sleep, backoff=self.backoff)[0]

    def download(self, url: str) -> bytes:
        # The reference says output files need the Authorization header; they expire after 1 h.
        return self._call("GET", url).content


def aspect_ratio(width: int, height: int) -> str:
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


class ReplicateImages:
    """`ImageProvider` drawing keyframes with FLUX.1 schnell on Replicate.

    The model takes an aspect ratio, not pixels, so the size follows the ratio of width:height.
    """

    def __init__(self, runner: ReplicateRunner) -> None:
        self.runner = runner

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        for item in requests:
            inputs = {
                "prompt": item.prompt,
                "seed": item.seed,
                "aspect_ratio": aspect_ratio(width, height),
                "num_outputs": 1,
                "output_format": "png",
            }
            try:
                output = self.runner.run(FLUX_SCHNELL, inputs)
                yield self.runner.download(output[0])
            except CloudError as error:
                raise ImageError(str(error)) from error

    def unload(self) -> None:
        """Nothing is held in memory; the model runs on Replicate."""


class ReplicateMotion:
    """`MotionProvider` animating a keyframe with Kling 2.6 on Replicate.

    The keyframe goes inline as a data URI; Replicate recommends a hosted URL above 256 KB, which
    needs a public file host this project does not have. Clips are 5 or 10 s, rounded up.
    """

    def __init__(self, runner: ReplicateRunner) -> None:
        self.runner = runner

    def render(
        self, keyframe: Path, depth: Path, move: CameraMove, seconds: float, output: Path
    ) -> None:
        duration = next((d for d in KLING_SECONDS if d >= math.ceil(seconds)), None)
        if duration is None:
            raise MotionError(
                f"Kling on Replicate renders at most {KLING_SECONDS[-1]} s; this scene needs "
                f"{seconds:.1f} s."
            )
        inputs = {
            "prompt": motion_prompt(move),
            "start_image": data_uri(keyframe, "image/png"),
            "duration": duration,
            "generate_audio": False,
        }
        try:
            url = self.runner.run(KLING, inputs)
            output.write_bytes(self.runner.download(url))
        except CloudError as error:
            raise MotionError(str(error)) from error
