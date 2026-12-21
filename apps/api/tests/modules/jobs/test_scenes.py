import os
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from reelforge.modules.jobs import SqliteJobStore
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import read_script
from tests.modules.jobs.builders import (
    STEPS,
    create,
    draw_keyframe,
    finish,
    write_job_script,
)


def test_a_job_has_no_scenes_before_its_script(client: TestClient) -> None:
    job_id = create(client)

    assert client.get(f"/api/jobs/{job_id}").json()["scenes"] == []


def test_scenes_come_from_the_script_and_the_keyframes_on_disk(
    client: TestClient, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)

    scenes = client.get(f"/api/jobs/{job_id}").json()["scenes"]

    assert len(scenes) == 6
    first, second = scenes[:2]
    assert first["keyframe"] == "keyframes/scene-01.png"
    assert isinstance(first["keyframe_version"], int)
    assert {k: first[k] for k in ("number", "narration", "image_prompt")} == {
        "number": 1,
        "narration": "Narration 1.",
        "image_prompt": "scene 1",
    }
    assert second | {"keyframe_version": None} == {
        "number": 2,
        "narration": "Narration 2.",
        "image_prompt": "scene 2",
        "keyframe": None,
        "keyframe_version": None,
    }
    path = f"/api/jobs/{job_id}/files/{first['keyframe']}"
    assert client.get(path).content == b"png"


def test_the_keyframe_version_changes_when_the_file_is_rewritten(
    client: TestClient, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)
    before = client.get(f"/api/jobs/{job_id}").json()["scenes"][0]["keyframe_version"]
    path = keyframe_path(jobs / job_id / "keyframes", 1)
    os.utime(path, ns=(10**18, 10**18 + 5 * 10**6))

    after = client.get(f"/api/jobs/{job_id}").json()["scenes"][0]["keyframe_version"]

    assert after == 10**18 // 10**6 + 5 != before


def test_regenerating_a_scene_queues_the_job_and_resets_the_steps_after_the_script(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(store, job_id)

    response = client.post(
        f"/api/jobs/{job_id}/scenes/3/regenerate", json={"image_prompt": "  a lit reef "}
    )

    assert response.status_code == 202
    job = response.json()
    assert (job["status"], job["video"]) == ("queued", None)
    assert [(step["name"], step["status"]) for step in job["steps"]] == [
        ("script", "done"),
        *[(name, "pending") for name in STEPS[1:]],
    ]
    assert job["steps"][1] | {"scenes_total": None} == {
        "name": "keyframes",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
        "round": None,
    }
    assert job["scenes"][2]["image_prompt"] == "a lit reef"
    scene = read_script(jobs / job_id / "script").scenes[2]
    assert (scene.image_prompt, scene.seed) == ("a lit reef", 42)


def test_regenerating_without_a_body_draws_a_new_variant_of_a_failed_job(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)
    draw_keyframe(jobs, job_id, 2)
    finish(store, job_id, "failed")

    response = client.post(f"/api/jobs/{job_id}/scenes/2/regenerate")

    assert response.status_code == 202
    assert [scene.seed for scene in read_script(jobs / job_id / "script").scenes] == [
        42,
        43,
        42,
        42,
        42,
        42,
    ]
    assert keyframe_path(jobs / job_id / "keyframes", 1).exists()
    assert not keyframe_path(jobs / job_id / "keyframes", 2).exists()
    assert [s["keyframe"] for s in response.json()["scenes"][:2]] == [
        "keyframes/scene-01.png",
        None,
    ]


@pytest.mark.parametrize("status", ["queued", "running"])
def test_a_job_that_is_not_finished_cannot_regenerate_a_scene(
    client: TestClient, db: sqlite3.Connection, jobs: Path, status: str
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
    db.commit()

    response = client.post(f"/api/jobs/{job_id}/scenes/1/regenerate")

    assert response.status_code == 409
    assert response.json() == {
        "code": "job_still_running",
        "message": "The video is still being made. Wait until it finishes, then try again.",
    }
    assert [scene.seed for scene in read_script(jobs / job_id / "script").scenes] == [42] * 6


def test_a_job_without_a_script_cannot_regenerate_a_scene(
    client: TestClient, store: SqliteJobStore
) -> None:
    job_id = create(client)
    store.finish(job_id, "failed")

    response = client.post(f"/api/jobs/{job_id}/scenes/1/regenerate")

    assert response.status_code == 409
    assert response.json()["code"] == "job_has_no_script"
    assert "Press Retry" in response.json()["message"]


@pytest.mark.parametrize("number", [0, 7])
def test_a_scene_out_of_range_is_404(
    client: TestClient, store: SqliteJobStore, jobs: Path, number: int
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(store, job_id)

    response = client.post(f"/api/jobs/{job_id}/scenes/{number}/regenerate")

    assert response.status_code == 404
    assert response.json() == {
        "code": "scene_not_found",
        "message": "This scene does not exist; the job has scenes 1 to 6.",
    }


def test_regenerating_in_an_unknown_job_is_404(client: TestClient) -> None:
    response = client.post("/api/jobs/nope/scenes/1/regenerate")

    assert (response.status_code, response.json()["code"]) == (404, "job_not_found")


@pytest.mark.parametrize("prompt", ["", "   ", "x" * 1001, 5])
def test_a_bad_image_prompt_is_422_with_one_line(
    client: TestClient, store: SqliteJobStore, jobs: Path, prompt: object
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(store, job_id)

    response = client.post(f"/api/jobs/{job_id}/scenes/1/regenerate", json={"image_prompt": prompt})

    assert response.status_code == 422
    assert response.json()["code"] == "request_not_valid"
    assert isinstance(response.json()["message"], str)
    assert "\n" not in response.json()["message"]
    assert [scene.seed for scene in read_script(jobs / job_id / "script").scenes] == [42] * 6


def test_a_prompt_of_1000_characters_is_accepted(
    client: TestClient, store: SqliteJobStore, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(store, job_id)

    response = client.post(
        f"/api/jobs/{job_id}/scenes/1/regenerate", json={"image_prompt": "x" * 1000}
    )

    assert response.status_code == 202
