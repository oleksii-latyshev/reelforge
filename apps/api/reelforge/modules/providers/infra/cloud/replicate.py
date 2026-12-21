import math
import time
from collections.abc import Iterator, Sequence
from typing import Any

import httpx

from reelforge.modules.providers.domain.media import ClipRequest, ImageRequest
from reelforge.modules.providers.domain.prompts import motion_prompt
from reelforge.modules.providers.errors import (
    ClipTooLongError,
    CloudError,
    ImageError,
    JobFailedError,
    MotionError,
)
from reelforge.modules.providers.infra.cloud.polling import (
    Backoff,
    Sleep,
    data_uri,
    poll,
    request,
    retry,
)

API = "https://api.replicate.com/v1"
FLUX_SCHNELL = "black-forest-labs/flux-schnell"
KLING = "kwaivgi/kling-v2.6"
KLING_SECONDS = (5, 10)
TRANSIENT_CODES = ("E1000", "E6716")


class ReplicateRunner:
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

    def _call(self, method: str, url: str, **kwargs: Any) -> httpx.Response:  # noqa: ANN401
        return request(
            self.client,
            method,
            url,
            sleep=self.sleep,
            backoff=self.backoff,
            headers=self.auth,
            **kwargs,
        )

    def run(self, model: str, inputs: dict[str, Any]) -> Any:  # noqa: ANN401
        return retry(lambda: self._run_once(model, inputs), sleep=self.sleep, backoff=self.backoff)

    def _run_once(self, model: str, inputs: dict[str, Any]) -> Any:  # noqa: ANN401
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
            raise JobFailedError(
                "Replicate",
                model,
                error,
                transient=status == "aborted" or any(code in error for code in TRANSIENT_CODES),
            )

        return poll(check, sleep=self.sleep, backoff=self.backoff)[0]

    def download(self, url: str) -> bytes:
        return self._call("GET", url).content


def aspect_ratio(width: int, height: int) -> str:
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


class ReplicateImages:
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
        return


class ReplicateMotion:
    def __init__(self, runner: ReplicateRunner) -> None:
        self.runner = runner

    def render(self, clip: ClipRequest) -> None:
        duration = next((d for d in KLING_SECONDS if d >= math.ceil(clip.seconds)), None)
        if duration is None:
            raise ClipTooLongError("Kling", "Replicate", KLING_SECONDS[-1], clip.seconds)
        inputs = {
            "prompt": motion_prompt(clip.move),
            "start_image": data_uri(clip.keyframe, "image/png"),
            "duration": duration,
            "generate_audio": False,
        }
        try:
            url = self.runner.run(KLING, inputs)
            clip.output.write_bytes(self.runner.download(url))
        except CloudError as error:
            raise MotionError(str(error)) from error
