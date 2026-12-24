import json
import shutil
from collections import Counter
from collections.abc import Callable, Iterator, Sequence
from contextlib import closing
from dataclasses import asdict
from pathlib import Path
from typing import Any

import pytest

from reelforge.core import connect
from reelforge.modules.jobs import UNEXPECTED, JobProviders, SqliteJobStore, run_next, steps_of
from reelforge.modules.providers import ImageRequest, LLMError
from reelforge.modules.workflows import Providers, parse
from tests.modules.workflows.builders import reviewed
from tests.modules.workflows.fakes import SCENES, Models, fakes, ignore_finished

TOPIC = "Why octopuses have three hearts"
STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")
SCENE_STEPS = ("keyframes", "depth", "voice", "subtitles", "motion")

needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="ffmpeg is not installed",
)


@pytest.fixture
def store(tmp_path: Path) -> SqliteJobStore:
    return SqliteJobStore(lambda: connect(tmp_path / "reelforge.db"))


def job_status(store: SqliteJobStore, job_id: str) -> str:
    stored = store.find(job_id)
    assert stored is not None
    return stored.record.status


def job_steps(store: SqliteJobStore, job_id: str) -> list[dict[str, Any]]:
    return [{"name": node.id, **asdict(node)} for node in steps_of(store.node_runs(job_id))]


@needs_ffmpeg
def test_worker_runs_the_oldest_queued_job_then_the_next(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    models = Models()
    first = store.create(TOPIC, "{}", None)
    second = store.create("Why the sky is blue", "{}", None)

    assert run_next(store, tmp_path, fakes(models), ignore_finished)

    assert (job_status(store, first), job_status(store, second)) == ("done", "queued")
    assert (tmp_path / first / "assemble" / "final.mp4").exists()
    assert models.most_at_once == 1
    for row in job_steps(store, first):
        assert row["status"] == "done"
        assert row["seconds"] is not None
        assert row["peak_memory_mb"] > 0
        assert row["error"] is None
        if row["name"] in SCENE_STEPS:
            assert (row["scenes_done"], row["scenes_total"]) == (6, 6)
        else:
            assert (row["scenes_done"], row["scenes_total"]) == (0, None)

    assert run_next(store, tmp_path, fakes(models), ignore_finished)
    assert job_status(store, second) == "done"
    assert not run_next(store, tmp_path, fakes(models), ignore_finished)


@needs_ffmpeg
def test_a_restarted_worker_resumes_the_running_job_without_redoing_finished_steps(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    interrupted = store.create(TOPIC, "{}", None)
    queued = store.create("Why the sky is blue", "{}", None)
    with pytest.raises(KeyboardInterrupt):
        run_next(store, tmp_path, fakes(Models(), kill_voice_at=3), ignore_finished)
    statuses = {row["name"]: row["status"] for row in job_steps(store, interrupted)}
    assert job_status(store, interrupted) == "running"
    assert [statuses[name] for name in ("depth", "voice", "subtitles")] == [
        "done",
        "running",
        "pending",
    ]
    script_seconds = job_steps(store, interrupted)[0]["seconds"]

    resumed = Models()
    assert run_next(store, tmp_path, fakes(resumed), ignore_finished)

    assert (job_status(store, interrupted), job_status(store, queued)) == ("done", "queued")
    assert all(row["status"] == "done" for row in job_steps(store, interrupted))
    assert set(resumed.calls) == {"voice", "transcriber", "motion"}
    assert resumed.calls["voice"] == SCENES - 2
    assert job_steps(store, interrupted)[0]["seconds"] == script_seconds


@needs_ffmpeg
def test_scene_progress_is_stored_while_a_step_runs(
    store: SqliteJobStore, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: dict[str, list[int]] = {name: [] for name in SCENE_STEPS}
    update = store.update_node

    def follow(job_id: str, node_id: str, **fields: Any) -> None:
        update(job_id, node_id, **fields)
        row = next((row for row in job_steps(store, job_id) if row["name"] == node_id), None)
        if row and row["status"] == "running" and "scenes_done" in fields:
            assert row["scenes_total"] == SCENES
            seen[node_id].append(row["scenes_done"])

    monkeypatch.setattr(store, "update_node", follow)
    store.create(TOPIC, "{}", None)
    with pytest.raises(KeyboardInterrupt):
        run_next(store, tmp_path, fakes(Models(), kill_voice_at=3), ignore_finished)
    assert seen["keyframes"] == list(range(SCENES + 1))
    assert seen["voice"] == [0, 1, 2]

    assert run_next(store, tmp_path, fakes(Models()), ignore_finished)

    assert seen["voice"] == [0, 1, 2, *range(2, SCENES + 1)]
    for name in ("depth", "subtitles", "motion"):
        assert seen[name] == list(range(SCENES + 1))


class OllamaDown:
    def generate_json(self, system: str, prompt: str, schema: dict[str, Any]) -> str:
        raise LLMError("Ollama is not running. Start it and press Retry.")

    def unload(self) -> None:
        pass


class BrokenImages:
    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        raise ZeroDivisionError

    def unload(self) -> None:
        pass


@pytest.mark.parametrize(
    ("break_step", "failed", "error"),
    [
        (
            lambda providers: {**providers, "ollama": OllamaDown},
            "script",
            "Ollama is not running. Start it and press Retry.",
        ),
        (lambda providers: {**providers, "flux2-klein": BrokenImages}, "keyframes", UNEXPECTED),
    ],
)
def test_a_failed_step_keeps_its_error_and_fails_the_job(
    store: SqliteJobStore,
    tmp_path: Path,
    break_step: Callable[[Providers], Providers],
    failed: str,
    error: str,
) -> None:
    providers = break_step(fakes(Models()))
    job_id = store.create(TOPIC, "{}", None)

    assert run_next(store, tmp_path, providers, ignore_finished)

    assert job_status(store, job_id) == "failed"
    rows = {row["name"]: row for row in job_steps(store, job_id)}
    assert rows[failed]["status"] == "failed"
    assert rows[failed]["error"] == error
    assert rows[failed]["seconds"] is not None
    assert rows["assemble"]["status"] == "pending"


def test_the_worker_runs_the_voice_the_job_chose(
    store: SqliteJobStore, tmp_path: Path, provider_keys: Callable[..., None]
) -> None:
    provider_keys("ELEVENLABS_API_KEY")
    providers = {**fakes(Models()), "ollama": OllamaDown}
    default = store.create(TOPIC, "{}", None)
    eleven = store.create(TOPIC, JobProviders(voice="elevenlabs").model_dump_json(), None)

    assert run_next(store, tmp_path, providers, ignore_finished)
    assert run_next(store, tmp_path, providers, ignore_finished)

    voices = [
        parse((tmp_path / job_id / "workflow.json").read_text()).node("voice").params["provider"]
        for job_id in (default, eleven)
    ]
    assert voices == ["kokoro", "elevenlabs"]
    assert job_status(store, default) == job_status(store, eleven) == "failed"


def test_a_job_whose_cloud_key_is_gone_fails_with_one_line(
    store: SqliteJobStore, tmp_path: Path, provider_keys: Callable[..., None]
) -> None:
    provider_keys("ELEVENLABS_API_KEY")
    job_id = store.create(TOPIC, JobProviders(voice="elevenlabs").model_dump_json(), None)
    provider_keys()

    assert run_next(store, tmp_path, fakes(Models()), ignore_finished)

    assert job_status(store, job_id) == "failed"
    script = job_steps(store, job_id)[0]
    assert (script["name"], script["status"]) == ("script", "failed")
    assert "needs ELEVENLABS_API_KEY" in script["error"]


@needs_ffmpeg
def test_a_job_folder_from_before_workflows_ends_with_every_step_done(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    job_id = store.create(TOPIC, "{}", None)
    assert run_next(store, tmp_path, fakes(Models()), ignore_finished)
    job_dir = tmp_path / job_id
    metrics = json.loads((job_dir / "metrics.json").read_text())
    metrics["steps"] = {
        name: {key: step[key] for key in ("status", "seconds", "peak_bytes")}
        for name, step in metrics["steps"].items()
        if name != "topic"
    }
    (job_dir / "metrics.json").write_text(json.dumps(metrics))
    (job_dir / "workflow.json").unlink()
    shutil.rmtree(job_dir / "topic")
    with closing(connect(tmp_path / "reelforge.db")) as db, db:
        db.execute("UPDATE jobs SET status = 'queued' WHERE id = ?", (job_id,))
    models = Models()

    assert run_next(store, tmp_path, fakes(models), ignore_finished)

    assert models.calls == Counter()
    assert [(row["name"], row["status"]) for row in job_steps(store, job_id)] == [
        (name, "done") for name in STEPS
    ]


def test_neither_a_broken_job_nor_one_that_waits_holds_up_the_next(
    store: SqliteJobStore, tmp_path: Path
) -> None:
    broken = store.create("Tides", "{}", None)
    (tmp_path / broken).mkdir()
    (tmp_path / broken / "metrics.json").write_text("not json")
    waiting = store.create("Volcanoes", "{}", reviewed())
    failing = store.create("Bees", "{}", None)
    providers = {**fakes(Models()), "flux2-klein": BrokenImages}

    while run_next(store, tmp_path, providers, ignore_finished):
        pass

    assert [job_status(store, job_id) for job_id in (broken, waiting, failing)] == [
        "failed",
        "waiting",
        "failed",
    ]
