import json
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest

from reelforge.providers.local.comfyui import ComfyUI
from reelforge.providers.motion import MotionError

type Handler = Callable[[httpx.Request], httpx.Response]


class FakeProcess:
    """Stands in for the ComfyUI server process."""

    def __init__(self, exit_code: int | None = None) -> None:
        self.exit_code = exit_code
        self.pid = 999_999  # No such process: its peak reads as 0.
        self.terminated = False

    def poll(self) -> int | None:
        return self.exit_code

    def terminate(self) -> None:
        self.terminated = True

    def wait(self, timeout: float | None = None) -> int:
        return 0

    def kill(self) -> None:
        pass


def install(home: Path) -> Path:
    (home / ".venv" / "bin").mkdir(parents=True)
    (home / ".venv" / "bin" / "python").write_text("")
    (home / "main.py").write_text("")
    return home


def server(
    home: Path, handler: Handler, process: FakeProcess | None = None
) -> tuple[ComfyUI, list[list[str]]]:
    launched: list[list[str]] = []
    started = process or FakeProcess()

    def start(command: list[str], cwd: Path, log: Path) -> Any:
        launched.append(command)
        return started

    comfy = ComfyUI(
        home,
        client=httpx.Client(transport=httpx.MockTransport(handler), base_url="http://comfy"),
        start=start,
        sleep=lambda _: None,
    )
    return comfy, launched


def running(routes: dict[str, Handler]) -> Handler:
    """A server that refuses connections until it is launched, then answers `routes`."""
    state = {"up": False}

    def handle(request: httpx.Request) -> httpx.Response:
        if not state["up"]:
            state["up"] = True  # The first probe checks the port is free.
            raise httpx.ConnectError("refused")
        for prefix, route in routes.items():
            if request.url.path.startswith(prefix):
                return route(request)
        return httpx.Response(200, json={})

    return handle


def test_refuses_to_start_without_an_install(tmp_path: Path) -> None:
    comfy, launched = server(tmp_path, running({}))

    with pytest.raises(MotionError, match="ComfyUI is not installed"):
        comfy.ensure_started()
    assert launched == []


def test_never_reuses_a_server_it_did_not_start(tmp_path: Path) -> None:
    comfy, launched = server(install(tmp_path), lambda _: httpx.Response(200, json={}))

    with pytest.raises(MotionError, match="already listens on port 8189"):
        comfy.ensure_started()
    assert launched == []


def test_starts_its_own_server_once_and_stops_it(tmp_path: Path) -> None:
    process = FakeProcess()
    comfy, launched = server(install(tmp_path), running({}), process)

    comfy.ensure_started()
    comfy.ensure_started()
    comfy.stop()

    assert len(launched) == 1
    assert launched[0][:2] == [str(tmp_path / ".venv" / "bin" / "python"), "main.py"]
    assert launched[0][launched[0].index("--listen") + 1] == "127.0.0.1"
    assert process.terminated


def test_reports_a_server_that_exits_while_starting(tmp_path: Path) -> None:
    comfy, _ = server(install(tmp_path), lambda _: httpx.Response(200), FakeProcess(exit_code=1))
    comfy.log.write_text("ModuleNotFoundError: No module named 'torch'\n")
    comfy.client = httpx.Client(
        transport=httpx.MockTransport(lambda _: (_ for _ in ()).throw(httpx.ConnectError("no"))),
        base_url="http://comfy",
    )

    with pytest.raises(MotionError, match="exited while starting: ModuleNotFoundError"):
        comfy.ensure_started()


def test_run_waits_for_the_history_and_returns_outputs(tmp_path: Path, recorded: Any) -> None:
    polls = {"count": 0}
    sent: list[dict[str, Any]] = []

    def prompt(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        return httpx.Response(200, json=recorded("comfyui", "prompt"))

    def history(request: httpx.Request) -> httpx.Response:
        polls["count"] += 1
        return httpx.Response(
            200, json={} if polls["count"] < 3 else recorded("comfyui", "history")
        )

    comfy, _ = server(install(tmp_path), running({"/prompt": prompt, "/history": history}))
    comfy.ensure_started()

    outputs = comfy.run({"1": {"class_type": "LoadImage", "inputs": {}}})

    assert sent[0]["prompt"]["1"]["class_type"] == "LoadImage"
    assert polls["count"] == 3
    assert any(outputs.values())


def test_run_reports_the_failing_node(tmp_path: Path, recorded: Any) -> None:
    routes: dict[str, Handler] = {
        "/prompt": lambda _: httpx.Response(200, json=recorded("comfyui", "prompt")),
        "/history": lambda _: httpx.Response(200, json=recorded("comfyui", "history-error")),
    }
    comfy, _ = server(install(tmp_path), running(routes))
    comfy.ensure_started()

    with pytest.raises(MotionError, match="ComfyUI failed: .*MPS backend out of memory"):
        comfy.run({})


def test_run_reports_a_rejected_workflow(tmp_path: Path) -> None:
    body = {"error": {"type": "prompt_outputs_failed_validation"}, "node_errors": {"7": {}}}
    routes: dict[str, Handler] = {"/prompt": lambda _: httpx.Response(400, json=body)}
    comfy, _ = server(install(tmp_path), running(routes))
    comfy.ensure_started()

    with pytest.raises(MotionError, match="rejected the workflow"):
        comfy.run({})


def test_upload_returns_the_name_load_image_reads(tmp_path: Path) -> None:
    image = tmp_path / "scene-01.png"
    image.write_bytes(b"png")
    seen: list[bytes] = []

    def upload(request: httpx.Request) -> httpx.Response:
        seen.append(request.content)
        return httpx.Response(200, json={"name": "scene-01.png", "subfolder": "", "type": "input"})

    comfy, _ = server(install(tmp_path / "comfy"), running({"/upload/image": upload}))
    comfy.ensure_started()

    assert comfy.upload(image) == "scene-01.png"
    assert b'name="image"; filename="scene-01.png"' in seen[0]


def test_stop_without_start_does_nothing(tmp_path: Path) -> None:
    comfy, launched = server(tmp_path, running({}))
    comfy.stop()
    assert launched == []


def test_launch_writes_the_server_output_to_its_log(tmp_path: Path) -> None:
    from reelforge.providers.local.comfyui import launch

    log = tmp_path / "reelforge.log"
    process = launch(["sh", "-c", "echo out; echo err >&2"], tmp_path, log)
    assert process.wait(timeout=10) == 0
    assert isinstance(process, subprocess.Popen)
    assert log.read_text().split() == ["out", "err"]
