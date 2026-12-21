import hashlib
import hmac
import json
from dataclasses import asdict, dataclass
from typing import Literal

type EventName = Literal["job.done", "job.failed", "job.waiting"]
type EventStatus = Literal["done", "failed", "waiting"]

EVENTS: dict[EventStatus, EventName] = {
    "done": "job.done",
    "failed": "job.failed",
    "waiting": "job.waiting",
}
TITLES: dict[EventStatus, str] = {
    "done": "Reelforge: video ready",
    "failed": "Reelforge: job failed",
    "waiting": "Reelforge: the script needs your review",
}


@dataclass(frozen=True)
class JobEvent:
    event: EventName
    job_id: str
    topic: str
    status: EventStatus
    failed_step: str | None
    error: str | None
    video_path: str | None
    video_url: str | None
    seconds: float | None
    peak_memory_mb: int | None

    def body(self) -> bytes:
        return json.dumps(asdict(self), separators=(",", ":")).encode()

    def title(self) -> str:
        return TITLES[self.status]

    def message(self) -> str:
        return f"{self.topic}: {self.error}" if self.status == "failed" else self.topic


def sign(body: bytes, secret: str) -> str:
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
