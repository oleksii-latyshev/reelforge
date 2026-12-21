import os
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from reelforge.modules.jobs import SqliteJobStore
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import read_script, write_script
from tests.modules.jobs.builders import (
    STEPS,
    create,
    draw_keyframe,
    finish,
    read_events,
    write_job_script,
)


def test_the_stream_of_a_finished_job_sends_everything_then_ends(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    for name in STEPS:
        store.update_node(job_id, name, status="done")
    store.finish(job_id, "done")

    received = list(read_events(client, job_id))

    assert [name for name, _ in received] == ["step"] * 7 + ["job"]
    assert [data["name"] for name, data in received[:7]] == list(STEPS)
    assert received[7][1] == {"status": "done", "video": "assemble/final.mp4"}


def test_the_stream_of_a_failed_job_carries_the_error(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    store.update_node(job_id, "script", status="failed", error="Ollama is not running.")
    store.finish(job_id, "failed")

    received = list(read_events(client, job_id))

    assert received[0][1]["error"] == "Ollama is not running."
    assert received[-1] == ("job", {"status": "failed", "video": None})


def test_the_stream_follows_changes_made_while_it_is_open(
    client: TestClient, store: SqliteJobStore, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 8:
            db.execute("UPDATE jobs SET status = 'running' WHERE id = ?", (job_id,))
            db.commit()
            store.update_node(job_id, "script", status="running")
        elif len(received) == 10:
            store.update_node(job_id, "script", status="failed", error="Boom.")
            store.finish(job_id, "failed")

    assert [(n, d.get("name") or d.get("status")) for n, d in received[7:]] == [
        ("job", "queued"),
        ("step", "script"),
        ("job", "running"),
        ("step", "script"),
        ("job", "failed"),
    ]
    assert received[-2][1]["error"] == "Boom."


def test_the_stream_of_an_unknown_job_is_404(client: TestClient) -> None:
    response = client.get("/api/jobs/nope/events")

    assert response.status_code == 404
    assert response.json() == {
        "code": "job_not_found",
        "message": "This job does not exist. Check the link or start a new video.",
    }


def test_the_stream_sends_every_scene_before_the_job(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)
    finish(store, job_id)

    received = list(read_events(client, job_id))

    assert [name for name, _ in received] == ["step"] * 7 + ["scene"] * 6 + ["job"]
    scenes = [data for name, data in received if name == "scene"]
    assert [scene["number"] for scene in scenes] == [1, 2, 3, 4, 5, 6]
    assert scenes[0]["keyframe"] == "keyframes/scene-01.png"
    assert scenes[1]["keyframe"] is None


def test_the_stream_sends_a_scene_when_its_keyframe_appears(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 14:
            draw_keyframe(jobs, job_id, 4)
        elif len(received) == 15:
            keyframe_path(jobs / job_id / "keyframes", 4).write_bytes(b"new")
            os.utime(keyframe_path(jobs / job_id / "keyframes", 4), ns=(10**18, 10**18))
        elif len(received) == 16:
            draw_keyframe(jobs, job_id, 5)
            finish(store, job_id)

    later = received[13:]
    assert [(n, d.get("number") or d.get("status")) for n, d in later[:3]] == [
        ("job", "queued"),
        ("scene", 4),
        ("scene", 4),
    ]
    assert later[1][1]["keyframe"] == "keyframes/scene-04.png"
    assert later[1][1]["keyframe_version"] != later[2][1]["keyframe_version"]
    assert received[-1][0] == "job"
    assert ("scene", 5) in [(n, d.get("number")) for n, d in later]
    assert [n for n, _ in later].index("job", 1) == len(later) - 1


def test_the_stream_sends_a_scene_when_its_prompt_changes(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 14:
            script = read_script(jobs / job_id / "script")
            script.scenes[0].image_prompt = "edited"
            write_script(script, jobs / job_id / "script")
            os.utime(jobs / job_id / "script" / "script.json", ns=(10**18, 10**18))
            finish(store, job_id)

    scenes = [d for n, d in received[14:] if n == "scene"]
    assert [(s["number"], s["image_prompt"]) for s in scenes] == [(1, "edited")]


def test_the_stream_sends_every_node_with_the_topic_input(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    store.update_node(job_id, "script", status="done", seconds=2.5, peak_memory_mb=900)
    store.finish(job_id, "failed")

    nodes = [data for name, data in read_events(client, job_id, nodes=True) if name == "node"]

    assert [node["id"] for node in nodes] == ["topic", *STEPS]
    assert nodes[1] == {
        "id": "script",
        "type": "script",
        "status": "done",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": 2.5,
        "peak_memory_mb": 900,
        "error": None,
        "round": None,
    }
