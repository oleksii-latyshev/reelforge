import subprocess
from collections.abc import Callable
from typing import Any

from reelforge.modules.notifications.domain import JobEvent
from reelforge.modules.notifications.ports import Channel

SCRIPT = (
    "on run argv",
    "display notification (item 2 of argv) with title (item 1 of argv)",
    "end run",
)
TIMEOUT_SECONDS = 10


def macos(run: Callable[..., Any] = subprocess.run) -> Channel:
    def send(event: JobEvent) -> None:
        arguments = [arg for line in SCRIPT for arg in ("-e", line)]
        run(
            ["osascript", *arguments, event.title(), event.message()],
            check=True,
            timeout=TIMEOUT_SECONDS,
        )

    return send
