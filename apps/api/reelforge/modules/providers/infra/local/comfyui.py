import subprocess
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from reelforge.modules.providers.errors import (
    ComfyUIAnswerError,
    ComfyUIExitedError,
    ComfyUIFailedError,
    ComfyUIMissingError,
    ComfyUIRejectedError,
    ComfyUIRunTimeoutError,
    ComfyUIStartTimeoutError,
    ComfyUIStoppedError,
    PortTakenError,
)

HOST = "127.0.0.1"
COMFYUI_PORT = 8189
BAD_REQUEST = 400
START_TIMEOUT = 300.0
RUN_TIMEOUT = 3600.0
POLL_SECONDS = 2.0

type Launch = Callable[[list[str], Path, Path], subprocess.Popen[bytes]]
type Sleep = Callable[[float], None]
type Stopped = Callable[[int], None]


def ignore_stopped(_: int) -> None:
    return


def launch(command: list[str], cwd: Path, log: Path) -> subprocess.Popen[bytes]:
    with log.open("wb") as output:
        return subprocess.Popen(  # noqa: S603
            command, cwd=cwd, stdout=output, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL
        )


@dataclass(frozen=True)
class Runtime:
    start: Launch = launch
    sleep: Sleep = time.sleep
    clock: Callable[[], float] = time.monotonic
    stopped: Stopped = ignore_stopped


class ComfyUI:
    def __init__(
        self,
        home: Path,
        arguments: tuple[str, ...] = (),
        client: httpx.Client | None = None,
        runtime: Runtime | None = None,
    ) -> None:
        self.home = home
        self.port = COMFYUI_PORT
        self.arguments = arguments
        self.client = client or httpx.Client(base_url=f"http://{HOST}:{COMFYUI_PORT}", timeout=60)
        self.runtime = runtime or Runtime()
        self.process: subprocess.Popen[bytes] | None = None

    @property
    def log(self) -> Path:
        return self.home / "reelforge.log"

    @property
    def python(self) -> Path:
        return self.home / ".venv" / "bin" / "python"

    def command(self) -> list[str]:
        return [
            str(self.python),
            "main.py",
            "--listen",
            HOST,
            "--port",
            str(self.port),
            "--disable-auto-launch",
            *self.arguments,
        ]

    def ensure_started(self) -> None:
        if self.process is not None:
            return
        if not (self.home / "main.py").exists() or not self.python.exists():
            raise ComfyUIMissingError(self.home)
        try:
            self.client.get("/system_stats")
        except httpx.TransportError:
            pass
        else:
            raise PortTakenError(self.port)
        self.process = self.runtime.start(self.command(), self.home, self.log)
        deadline = self.runtime.clock() + START_TIMEOUT
        while self.runtime.clock() < deadline:
            if self.process.poll() is not None:
                self.process = None
                raise ComfyUIExitedError(self.log_tail())
            try:
                self.client.get("/system_stats").raise_for_status()
            except httpx.TransportError:
                self.runtime.sleep(1.0)
            else:
                return
        self.stop()
        raise ComfyUIStartTimeoutError(START_TIMEOUT)

    def upload(self, image: Path) -> str:
        response = self.client.post(
            "/upload/image",
            files={"image": (image.name, image.read_bytes(), "image/png")},
            data={"overwrite": "true"},
        )
        self.check(response)
        body = response.json()
        subfolder = body.get("subfolder") or ""
        return f"{subfolder}/{body['name']}" if subfolder else str(body["name"])

    def run(self, graph: dict[str, Any]) -> dict[str, Any]:
        response = self.client.post("/prompt", json={"prompt": graph})
        if response.status_code == BAD_REQUEST:
            raise ComfyUIRejectedError(response.text[:2000])
        self.check(response)
        prompt_id = response.json()["prompt_id"]
        deadline = self.runtime.clock() + RUN_TIMEOUT
        while self.runtime.clock() < deadline:
            history = self.client.get(f"/history/{prompt_id}")
            self.check(history)
            entry = history.json().get(prompt_id)
            if entry and entry.get("status", {}).get("completed"):
                return dict(entry["outputs"])
            if entry and entry.get("status", {}).get("status_str") == "error":
                raise ComfyUIFailedError(failure(entry["status"]))
            if self.process is not None and self.process.poll() is not None:
                raise ComfyUIStoppedError(self.log_tail())
            self.runtime.sleep(POLL_SECONDS)
        raise ComfyUIRunTimeoutError(RUN_TIMEOUT)

    def download(self, file: dict[str, str]) -> bytes:
        response = self.client.get(
            "/view",
            params={
                "filename": file["filename"],
                "subfolder": file.get("subfolder", ""),
                "type": file.get("type", "output"),
            },
        )
        self.check(response)
        return response.content

    def stop(self) -> None:
        process, self.process = self.process, None
        if process is None:
            return
        self.runtime.stopped(process.pid)
        process.terminate()
        try:
            process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()

    def log_tail(self) -> str:
        if not self.log.exists():
            return "no output"
        return self.log.read_text(errors="replace").strip()[-2000:] + f" (log: {self.log})"

    @staticmethod
    def check(response: httpx.Response) -> None:
        if response.is_error:
            raise ComfyUIAnswerError(
                response.status_code, response.request.url.path, response.text[:500]
            )


def failure(status: dict[str, Any]) -> str:
    for kind, details in status.get("messages", []):
        if kind == "execution_error":
            node = details.get("node_type", "a node")
            return f"{node}: {details.get('exception_message', '').strip()}"
    return "no error message"
