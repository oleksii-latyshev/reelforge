"""A ComfyUI server this process starts, drives over HTTP and stops.

ComfyUI is installed outside the repository with its own Python environment
(docs/engineering/repository.md). The server is started on first use and stopped by `stop`, so its
model leaves memory when the step that needed it ends (AGENTS.md: one heavy model at a time).

HTTP API (ComfyUI `server.py`): `POST /upload/image` takes a multipart `image` field;
`POST /prompt` queues a graph in API format and answers `prompt_id` or `node_errors`;
`GET /history/<prompt_id>` is empty until the graph has run, then holds its status and each output
node's files; `GET /view` downloads a file; `POST /free` unloads the models.
"""

import subprocess
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx

from reelforge.modules.steps.infra.memory import COMFYUI_PORT, server_stopped
from reelforge.providers.motion import MotionError

HOST = "127.0.0.1"
# Not ComfyUI's default 8188, so a ComfyUI the owner runs by hand is never reused.
PORT = COMFYUI_PORT
START_TIMEOUT = 300.0
RUN_TIMEOUT = 3600.0
POLL_SECONDS = 2.0

type Launch = Callable[[list[str], Path, Path], subprocess.Popen[bytes]]
type Sleep = Callable[[float], None]


def launch(command: list[str], cwd: Path, log: Path) -> subprocess.Popen[bytes]:
    """Start the server with its output in `log`: an unread pipe would fill up and stall it."""
    with log.open("wb") as output:
        return subprocess.Popen(
            command, cwd=cwd, stdout=output, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL
        )


class ComfyUI:
    def __init__(
        self,
        home: Path,
        *,
        port: int = PORT,
        arguments: tuple[str, ...] = (),
        client: httpx.Client | None = None,
        start: Launch = launch,
        sleep: Sleep = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.home = home
        self.port = port
        self.arguments = arguments
        self.client = client or httpx.Client(base_url=f"http://{HOST}:{port}", timeout=60)
        self.start = start
        self.sleep = sleep
        self.clock = clock
        self.process: subprocess.Popen[bytes] | None = None

    @property
    def log(self) -> Path:
        """The server's output, rewritten on every start; kept for reading after a failure."""
        return self.home / "reelforge.log"

    @property
    def python(self) -> Path:
        return self.home / ".venv" / "bin" / "python"

    def command(self) -> list[str]:
        return [
            str(self.python), "main.py",
            "--listen", HOST, "--port", str(self.port),
            "--disable-auto-launch",
            *self.arguments,
        ]  # fmt: skip

    def ensure_started(self) -> None:
        """Start the server unless this object already did, and wait until it answers."""
        if self.process is not None:
            return
        if not (self.home / "main.py").exists() or not self.python.exists():
            raise MotionError(
                f"ComfyUI is not installed in {self.home}; follow docs/engineering/repository.md "
                "or set REELFORGE_COMFYUI to its folder."
            )
        try:
            self.client.get("/system_stats")
        except httpx.TransportError:
            pass
        else:
            raise MotionError(
                f"Another program already listens on port {self.port}; stop it and run again."
            )
        self.process = self.start(self.command(), self.home, self.log)
        deadline = self.clock() + START_TIMEOUT
        while self.clock() < deadline:
            if self.process.poll() is not None:
                self.process = None
                raise MotionError(f"ComfyUI exited while starting: {self.log_tail()}")
            try:
                self.client.get("/system_stats").raise_for_status()
                return
            except httpx.TransportError:
                self.sleep(1.0)
        self.stop()
        raise MotionError(f"ComfyUI did not answer within {START_TIMEOUT:.0f} s.")

    def upload(self, image: Path) -> str:
        """Copy an image into ComfyUI's input folder; return the name a `LoadImage` node reads."""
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
        """Queue a graph, wait for it and return its outputs, keyed by node id."""
        response = self.client.post("/prompt", json={"prompt": graph})
        if response.status_code == 400:
            raise MotionError(f"ComfyUI rejected the workflow: {response.text[:2000]}")
        self.check(response)
        prompt_id = response.json()["prompt_id"]
        deadline = self.clock() + RUN_TIMEOUT
        while self.clock() < deadline:
            history = self.client.get(f"/history/{prompt_id}")
            self.check(history)
            entry = history.json().get(prompt_id)
            if entry and entry.get("status", {}).get("completed"):
                return dict(entry["outputs"])
            if entry and entry.get("status", {}).get("status_str") == "error":
                raise MotionError(f"ComfyUI failed: {failure(entry['status'])}")
            if self.process is not None and self.process.poll() is not None:
                raise MotionError(f"ComfyUI stopped while rendering: {self.log_tail()}")
            self.sleep(POLL_SECONDS)
        raise MotionError(f"ComfyUI did not finish within {RUN_TIMEOUT:.0f} s.")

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
        """Stop the server this object started; its memory goes with the process."""
        process, self.process = self.process, None
        if process is None:
            return
        server_stopped(process.pid)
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
            raise MotionError(
                f"ComfyUI answered {response.status_code} to {response.request.url.path}: "
                f"{response.text[:500]}"
            )


def failure(status: dict[str, Any]) -> str:
    """The exception message ComfyUI records in a failed prompt's status messages."""
    for kind, details in status.get("messages", []):
        if kind == "execution_error":
            node = details.get("node_type", "a node")
            return f"{node}: {details.get('exception_message', '').strip()}"
    return "no error message"
