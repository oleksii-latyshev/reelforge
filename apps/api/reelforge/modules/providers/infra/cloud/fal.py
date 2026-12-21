import math
from collections.abc import Iterator, Sequence
from typing import Any, Literal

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
    Call,
    Retries,
    data_uri,
    poll,
    request,
    retry,
)

QUEUE = "https://queue.fal.run"
FLUX_SCHNELL = "fal-ai/flux/schnell"
KLING = "fal-ai/kling-video/o3/standard/image-to-video"
VEO = "fal-ai/veo3/fast/image-to-video"
VEO_SECONDS = (4, 6, 8)
KLING_SECONDS = range(3, 16)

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
    def __init__(
        self, key: str, client: httpx.Client | None = None, retries: Retries | None = None
    ) -> None:
        self.auth = {"Authorization": f"Key {key}"}
        self.client = client or httpx.Client(timeout=60)
        self.retries = retries or Retries()

    def _call(
        self, method: str, url: str, arguments: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        call = Call(method, url, headers=self.auth, json=arguments)
        body: dict[str, Any] = request(self.client, call, self.retries).json()
        return body

    def run(self, model: str, arguments: dict[str, Any]) -> dict[str, Any]:
        return retry(lambda: self._run_once(model, arguments), self.retries)

    def _run_once(self, model: str, arguments: dict[str, Any]) -> dict[str, Any]:
        submitted = self._call("POST", f"{QUEUE}/{model}", arguments)
        status_url, response_url = submitted["status_url"], submitted["response_url"]

        def check() -> bool | None:
            status = self._call("GET", status_url)
            if status["status"] != "COMPLETED":
                return None
            if status.get("error"):
                error_type = status.get("error_type", "")
                raise JobFailedError(
                    "fal",
                    model,
                    f"{status['error']} ({error_type})",
                    transient=error_type in TRANSIENT_ERRORS,
                )
            return True

        poll(check, self.retries)
        return self._call("GET", response_url)

    def download(self, url: str) -> bytes:
        return request(self.client, Call("GET", url), self.retries).content


class FalImages:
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
        return


class FalMotion:
    def __init__(self, queue: FalQueue, model: Literal["kling", "veo"]) -> None:
        self.queue = queue
        self.model = model

    def render(self, clip: ClipRequest) -> None:
        allowed = KLING_SECONDS if self.model == "kling" else VEO_SECONDS
        duration = next((d for d in allowed if d >= math.ceil(clip.seconds)), None)
        if duration is None:
            raise ClipTooLongError(self.model, "fal", max(allowed), clip.seconds)
        arguments: dict[str, Any] = {
            "prompt": motion_prompt(clip.move),
            "image_url": data_uri(clip.keyframe, "image/png"),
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
            clip.output.write_bytes(self.queue.download(result["video"]["url"]))
        except CloudError as error:
            raise MotionError(str(error)) from error
