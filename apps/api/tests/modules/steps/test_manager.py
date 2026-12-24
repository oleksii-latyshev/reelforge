import json
import sys
from functools import partial
from pathlib import Path

import pytest

from reelforge.core import process, this_mac
from reelforge.modules.steps import NoModel, Step, run_step
from reelforge.modules.steps.infra import memory
from reelforge.modules.steps.service import manager
from tests.modules.steps.fakes import FakeModel


def test_the_model_is_loaded_before_the_step_and_unloaded_after(tmp_path: Path) -> None:
    events: list[str] = []
    step = Step("voice", lambda: FakeModel(events), lambda job, model: events.append("run"))

    metrics = run_step(step, tmp_path)

    assert events == ["load", "run", "unload"]
    assert metrics.status == "done"
    assert metrics.peak_bytes > 0


def test_a_failed_step_still_unloads_and_is_recorded(tmp_path: Path) -> None:
    events: list[str] = []

    def fail(job: Path, model: FakeModel) -> None:
        raise RuntimeError("out of memory")

    with pytest.raises(RuntimeError, match="out of memory"):
        run_step(Step("keyframes", lambda: FakeModel(events), fail), tmp_path)

    assert events == ["load", "unload"]
    metrics = json.loads((tmp_path / "metrics.json").read_text())
    assert metrics["steps"]["keyframes"]["status"] == "failed"


def test_metrics_json_keeps_every_step(tmp_path: Path) -> None:
    for name in ("script", "assemble"):
        run_step(Step(name, NoModel, lambda job, model: None), tmp_path)

    metrics = json.loads((tmp_path / "metrics.json").read_text())
    assert metrics["peak_limit_bytes"] == this_mac().peak_limit
    assert list(metrics["steps"]) == ["script", "assemble"]
    assert set(metrics["steps"]["script"]) == {"status", "seconds", "peak_bytes"}
    assert not list(tmp_path.glob("*tmp*"))


def test_a_server_that_ended_after_pgrep_adds_nothing() -> None:
    assert memory.served_peak(999_999) == 0


@pytest.mark.skipif(sys.platform != "darwin", reason="Linux measures only this process")
def test_a_server_stopped_during_the_step_still_counts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(memory, "served_peak", lambda pid: 9 * 1024**3)
    memory.reset_peak()
    memory.server_stopped(123)

    assert memory.peak() >= 9 * 1024**3
    memory.reset_peak()
    assert memory.stopped_servers == []


def test_the_largest_child_process_is_added_to_the_peak(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(memory, "child_peak", lambda: 9 * 1024**3)

    assert memory.peak() >= 9 * 1024**3


def test_a_new_step_forgets_the_earlier_child_processes() -> None:
    process.run_command([sys.executable, "-c", "pass"])
    memory.reset_peak()

    assert process.child_peak() == 0


def test_the_previous_model_is_gone_before_the_next_peak_is_measured(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    events: list[str] = []

    class Named:
        def __init__(self, name: str) -> None:
            self.name = name
            events.append(f"load {name}")

        def unload(self) -> None:
            events.append(f"unload {self.name}")

    monkeypatch.setattr(manager, "reset_peak", lambda: events.append("reset"))
    loaded = manager.Loaded()
    for name, model in (("a", "flux"), ("b", "flux"), ("c", "depth")):
        step = Step(name, partial(Named, model), lambda job, loaded: None, model)
        run_step(step, tmp_path, loaded)

    assert events == ["reset", "load flux", "reset", "unload flux", "reset", "load depth"]
