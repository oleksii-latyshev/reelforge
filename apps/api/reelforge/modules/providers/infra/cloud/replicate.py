import math
from collections.abc import Iterator, Sequence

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
from reelforge.shared import JsonValue

API = "https://api.replicate.com/v1"
FLUX_SCHNELL = "black-forest-labs/flux-schnell"
KLING = "kwaivgi/kling-v2.6"
KLING_SECONDS = (5, 10)
TRANSIENT_CODES = ("E1000", "E6716")


class ReplicateRunner:
    def __init__(
        self, token: str, client: httpx.Client | None = None, retries: Retries | None = None
    ) -> None:
        self.auth = {"Authorization": f"Bearer {token}"}
        self.client = client or httpx.Client(timeout=60)
        self.retries = retries or Retries()

    def _call(self, method: str, url: str, body: JsonValue = None) -> httpx.Response:
        return request(self.client, Call(method, url, headers=self.auth, json=body), self.retries)

    def run(self, model: str, inputs: dict[str, JsonValue]) -> str:
        return retry(lambda: self._run_once(model, inputs), self.retries)

    def _run_once(self, model: str, inputs: dict[str, JsonValue]) -> str:
        created = self._call("POST", f"{API}/models/{model}/predictions", {"input": inputs})
        url = created.json()["urls"]["get"]

        def check() -> str | None:
            prediction = self._call("GET", url).json()
            status = prediction["status"]
            if status in ("starting", "processing"):
                return None
            if status == "succeeded":
                return output_url(model, prediction["output"])
            error = str(prediction.get("error") or status)
            raise JobFailedError(
                "Replicate",
                model,
                error,
                transient=status == "aborted" or any(code in error for code in TRANSIENT_CODES),
            )

        return poll(check, self.retries)

    def download(self, url: str) -> bytes:
        return self._call("GET", url).content


def output_url(model: str, output: JsonValue) -> str:
    url = output[0] if isinstance(output, list) and output else output
    if not isinstance(url, str):
        raise JobFailedError("Replicate", model, "returned no output URL", transient=False)
    return url


def aspect_ratio(width: int, height: int) -> str:
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


class ReplicateImages:
    def __init__(self, runner: ReplicateRunner) -> None:
        self.runner = runner

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        for item in requests:
            inputs: dict[str, JsonValue] = {
                "prompt": item.prompt,
                "seed": item.seed,
                "aspect_ratio": aspect_ratio(width, height),
                "num_outputs": 1,
                "output_format": "png",
            }
            try:
                output = self.runner.run(FLUX_SCHNELL, inputs)
                yield self.runner.download(output)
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
        inputs: dict[str, JsonValue] = {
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
