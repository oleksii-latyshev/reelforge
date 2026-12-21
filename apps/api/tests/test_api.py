"""The HTTP and SSE API on a temporary queue; no worker runs, so tests change the database."""

import json
import os
import sqlite3
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from reelforge import app as app_module
from reelforge.app import create_app
from reelforge.cli import JobProviders, job_workflow_for
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import Scene, Script, read_script, write_script
from reelforge.providers.cloud.elevenlabs import KEY_VARIABLE
from reelforge.queue import store
from reelforge.workflow.model import parse, template
from reelforge.workflow.nodes import PROVIDERS

TOPIC = "Why octopuses have three hearts"
# The steps of a job that runs the `explainer-reel` template.
STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")


@pytest.fixture
def jobs(tmp_path: Path) -> Path:
    return tmp_path / "jobs"


@pytest.fixture
def client(jobs: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(app_module, "POLL_SECONDS", 0.01)
    with TestClient(create_app(jobs)) as client:
        yield client


@pytest.fixture
def db(client: TestClient, jobs: Path) -> sqlite3.Connection:
    client.get("/api/health")  # the database is created by the first request that needs it
    return store.connect(jobs / "reelforge.db")


def create(client: TestClient, **body: object) -> str:
    response = client.post("/api/jobs", json={"topic": TOPIC, **body})
    assert response.status_code == 201
    job_id: str = response.json()["id"]
    return job_id


def test_create_returns_a_queued_job_with_every_step_pending(client: TestClient) -> None:
    response = client.post("/api/jobs", json={"topic": f"  {TOPIC}  "})

    assert response.status_code == 201
    job = response.json()
    assert (job["topic"], job["status"], job["video"]) == (TOPIC, "queued", None)
    assert [step["name"] for step in job["steps"]] == list(STEPS)
    assert job["steps"][0] == {
        "name": "script",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
        "round": None,
    }


def test_the_default_voice_is_kokoro(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)

    assert db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0] == "{}"
    assert template().node("voice").params["provider"] == "kokoro"


@pytest.mark.parametrize(
    ("body", "detail"),
    [
        ({"topic": "   "}, "The topic is empty. Enter a topic and try again."),
        (
            {"topic": "x" * 201},
            "The topic is longer than 200 characters. Shorten it and try again.",
        ),
    ],
)
def test_a_bad_topic_is_rejected_with_one_line(
    client: TestClient, body: dict[str, str], detail: str
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert response.json() == {"detail": detail}


@pytest.mark.parametrize(
    "body", [{}, {"topic": 5}, {"topic": TOPIC, "providers": {"voice": "fal"}},
             {"topic": TOPIC, "providers": {"images": "fal"}}]
)  # fmt: skip
def test_other_invalid_requests_get_a_string_detail(
    client: TestClient, body: dict[str, object]
) -> None:
    response = client.post("/api/jobs", json=body)

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)
    assert "\n" not in response.json()["detail"]


def test_a_topic_of_200_characters_is_accepted(client: TestClient) -> None:
    assert client.post("/api/jobs", json={"topic": "x" * 200}).status_code == 201


def test_elevenlabs_without_its_key_is_rejected_at_creation(
    client: TestClient, db: sqlite3.Connection
) -> None:
    response = client.post("/api/jobs", json={"topic": TOPIC, "providers": {"voice": "elevenlabs"}})

    assert response.status_code == 422
    assert KEY_VARIABLE in response.json()["detail"]
    assert db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0] == 0


def test_elevenlabs_with_its_key_is_stored_for_the_worker(
    client: TestClient, db: sqlite3.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")

    job_id = create(client, providers={"voice": "elevenlabs"})

    stored = db.execute("SELECT providers FROM jobs WHERE id = ?", (job_id,)).fetchone()[0]
    assert json.loads(stored) == {"voice": "elevenlabs"}


def test_get_returns_the_job_or_404(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)
    store.update_node(db, job_id, "script", status="done", seconds=1.5, peak_memory_mb=300)
    store.set_scenes_total(db, job_id, STEPS[1:6], 6)

    job = client.get(f"/api/jobs/{job_id}").json()

    assert job["steps"][0]["status"] == "done"
    assert (job["steps"][0]["seconds"], job["steps"][0]["peak_memory_mb"]) == (1.5, 300)
    assert job["steps"][1]["scenes_total"] == 6
    missing = client.get("/api/jobs/nope")
    assert missing.status_code == 404
    assert missing.json() == {
        "detail": "This job does not exist. Check the link or start a new video."
    }


def test_list_returns_the_newest_jobs_first(client: TestClient, db: sqlite3.Connection) -> None:
    first, second, third = create(client), create(client), create(client)
    store.finish_job(db, first, "done")

    jobs = client.get("/api/jobs").json()

    assert [job["id"] for job in jobs] == [third, second, first]
    assert jobs[2]["status"] == "done"
    assert jobs[2]["video"] == "assemble/final.mp4"
    assert set(jobs[0]) == {"id", "topic", "status", "video", "created_at"}
    assert [job["id"] for job in client.get("/api/jobs?limit=2").json()] == [third, second]
    assert client.get("/api/jobs?limit=0").status_code == 422


def test_a_done_job_names_its_video(client: TestClient, db: sqlite3.Connection) -> None:
    job_id = create(client)
    store.finish_job(db, job_id, "done")

    assert client.get(f"/api/jobs/{job_id}").json()["video"] == "assemble/final.mp4"


def test_retry_queues_a_failed_job_with_its_failed_step_pending(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.update_node(db, job_id, "script", status="done")
    store.update_node(db, job_id, "keyframes", status="failed", error="Broken.", seconds=3.0)
    store.finish_job(db, job_id, "failed")

    response = client.post(f"/api/jobs/{job_id}/retry")

    assert response.status_code == 202
    job = response.json()
    assert job["status"] == "queued"
    script, keyframes = job["steps"][:2]
    assert script["status"] == "done"
    assert keyframes | {"scenes_total": None} == {
        "name": "keyframes",
        "status": "pending",
        "scenes_done": 0,
        "scenes_total": None,
        "seconds": None,
        "peak_memory_mb": None,
        "error": None,
        "round": None,
    }


@pytest.mark.parametrize("status", ["queued", "running", "done"])
def test_only_a_failed_job_can_be_retried(
    client: TestClient, db: sqlite3.Connection, status: str
) -> None:
    job_id = create(client)
    db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
    db.commit()

    response = client.post(f"/api/jobs/{job_id}/retry")

    assert response.status_code == 409
    assert response.json() == {"detail": "Only a failed job can be retried."}


def test_retrying_an_unknown_job_is_404(client: TestClient) -> None:
    assert client.post("/api/jobs/nope/retry").status_code == 404


def write_job_script(jobs: Path, job_id: str, scenes: int = 6) -> None:
    script = Script(
        topic=TOPIC,
        character="a small orange cartoon octopus",
        style="soft 3D illustration",
        scenes=[
            Scene(narration=f"Narration {n}.", image_prompt=f"scene {n}")
            for n in range(1, scenes + 1)
        ],
    )
    write_script(script, jobs / job_id / "script")


def draw_keyframe(jobs: Path, job_id: str, number: int, content: bytes = b"png") -> None:
    path = keyframe_path(jobs / job_id / "keyframes", number)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)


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


def finish(db: sqlite3.Connection, job_id: str, status: str = "done") -> None:
    for name in STEPS:
        store.update_node(db, job_id, name, status="done", scenes_done=6, seconds=2.0)
    db.execute("UPDATE jobs SET status = ? WHERE id = ?", (status, job_id))
    db.commit()


def test_regenerating_a_scene_queues_the_job_and_resets_the_steps_after_the_script(
    client: TestClient, db: sqlite3.Connection, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(db, job_id)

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
    client: TestClient, db: sqlite3.Connection, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)
    draw_keyframe(jobs, job_id, 2)
    finish(db, job_id, "failed")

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
        "detail": "The video is still being made. Wait until it finishes, then try again."
    }
    assert [scene.seed for scene in read_script(jobs / job_id / "script").scenes] == [42] * 6


def test_a_job_without_a_script_cannot_regenerate_a_scene(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.finish_job(db, job_id, "failed")

    response = client.post(f"/api/jobs/{job_id}/scenes/1/regenerate")

    assert response.status_code == 409
    assert "Press Retry" in response.json()["detail"]


@pytest.mark.parametrize("number", [0, 7])
def test_a_scene_out_of_range_is_404(
    client: TestClient, db: sqlite3.Connection, jobs: Path, number: int
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(db, job_id)

    response = client.post(f"/api/jobs/{job_id}/scenes/{number}/regenerate")

    assert response.status_code == 404
    assert response.json() == {"detail": "This scene does not exist; the job has scenes 1 to 6."}


def test_regenerating_in_an_unknown_job_is_404(client: TestClient) -> None:
    assert client.post("/api/jobs/nope/scenes/1/regenerate").status_code == 404


@pytest.mark.parametrize("prompt", ["", "   ", "x" * 1001, 5])
def test_a_bad_image_prompt_is_422_with_one_line(
    client: TestClient, db: sqlite3.Connection, jobs: Path, prompt: object
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(db, job_id)

    response = client.post(f"/api/jobs/{job_id}/scenes/1/regenerate", json={"image_prompt": prompt})

    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)
    assert "\n" not in response.json()["detail"]
    assert [scene.seed for scene in read_script(jobs / job_id / "script").scenes] == [42] * 6


def test_a_prompt_of_1000_characters_is_accepted(
    client: TestClient, db: sqlite3.Connection, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    finish(db, job_id)

    response = client.post(
        f"/api/jobs/{job_id}/scenes/1/regenerate", json={"image_prompt": "x" * 1000}
    )

    assert response.status_code == 202


def test_files_are_served_from_the_job_folder(client: TestClient, jobs: Path) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / job_id / "assemble" / "final.mp4").write_bytes(b"video")

    response = client.get(f"/api/jobs/{job_id}/files/assemble/final.mp4")

    assert (response.status_code, response.content) == (200, b"video")
    assert response.headers["cache-control"] == "no-cache"


@pytest.mark.parametrize(
    "path",
    [
        "missing.txt",
        "assemble",  # a folder
        "../secret.txt",
        "%2e%2e/secret.txt",
        "..%2fsecret.txt",
        "assemble/../../secret.txt",
        "%2Fetc/passwd",
        "/etc/passwd",
        "link/secret.txt",  # a symlink out of the folder
        "link-file",
        "bad%00name",
    ],
)
def test_files_outside_the_job_folder_or_missing_are_404(
    client: TestClient, jobs: Path, path: str
) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / "secret.txt").write_text("secret")
    (jobs / job_id / "link").symlink_to(jobs, target_is_directory=True)
    (jobs / job_id / "link-file").symlink_to(jobs / "secret.txt")

    response = client.get(f"/api/jobs/{job_id}/files/{path}")

    assert response.status_code == 404
    assert b"secret" not in response.content


def test_files_of_an_unknown_job_are_404(client: TestClient, jobs: Path) -> None:
    (jobs / "secret.txt").parent.mkdir(parents=True, exist_ok=True)
    (jobs / "secret.txt").write_text("secret")

    assert client.get("/api/jobs/../files/secret.txt").status_code == 404
    assert client.get("/api/jobs/nope/files/secret.txt").status_code == 404


def read_events(
    client: TestClient, job_id: str, nodes: bool = False
) -> Iterator[tuple[str, dict[str, object]]]:
    """The (event, data) pairs of the stream, as they arrive; `node` events only with `nodes`."""
    with client.stream("GET", f"/api/jobs/{job_id}/events") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        name = ""
        for line in response.iter_lines():
            if line.startswith("event:"):
                name = line.removeprefix("event:").strip()
            elif line.startswith("data:") and (nodes or name != "node"):
                yield name, json.loads(line.removeprefix("data:"))


def test_the_stream_of_a_finished_job_sends_everything_then_ends(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    for name in STEPS:
        store.update_node(db, job_id, name, status="done")
    store.finish_job(db, job_id, "done")

    received = list(read_events(client, job_id))

    assert [name for name, _ in received] == ["step"] * 7 + ["job"]
    assert [data["name"] for name, data in received[:7]] == list(STEPS)
    assert received[7][1] == {"status": "done", "video": "assemble/final.mp4"}


def test_the_stream_of_a_failed_job_carries_the_error(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.update_node(db, job_id, "script", status="failed", error="Ollama is not running.")
    store.finish_job(db, job_id, "failed")

    received = list(read_events(client, job_id))

    assert received[0][1]["error"] == "Ollama is not running."
    assert received[-1] == ("job", {"status": "failed", "video": None})


def test_the_stream_follows_changes_made_while_it_is_open(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 8:  # the 7 steps and the job, as the stream starts
            db.execute("UPDATE jobs SET status = 'running' WHERE id = ?", (job_id,))
            db.commit()
            store.update_node(db, job_id, "script", status="running")
        elif len(received) == 10:  # the script step, then the job going to running
            store.update_node(db, job_id, "script", status="failed", error="Boom.")
            store.finish_job(db, job_id, "failed")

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
        "detail": "This job does not exist. Check the link or start a new video."
    }


def test_the_stream_sends_every_scene_before_the_job(
    client: TestClient, db: sqlite3.Connection, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    draw_keyframe(jobs, job_id, 1)
    finish(db, job_id)

    received = list(read_events(client, job_id))

    assert [name for name, _ in received] == ["step"] * 7 + ["scene"] * 6 + ["job"]
    scenes = [data for name, data in received if name == "scene"]
    assert [scene["number"] for scene in scenes] == [1, 2, 3, 4, 5, 6]
    assert scenes[0]["keyframe"] == "keyframes/scene-01.png"
    assert scenes[1]["keyframe"] is None


def test_the_stream_sends_a_scene_when_its_keyframe_appears(
    client: TestClient, db: sqlite3.Connection, jobs: Path
) -> None:
    job_id = create(client)
    write_job_script(jobs, job_id)
    received: list[tuple[str, dict[str, object]]] = []

    for name, data in read_events(client, job_id):
        received.append((name, data))
        if len(received) == 14:  # 7 steps, 6 scenes and the job, as the stream starts
            draw_keyframe(jobs, job_id, 4)
        elif len(received) == 15:  # the scene with its keyframe
            keyframe_path(jobs / job_id / "keyframes", 4).write_bytes(b"new")
            os.utime(keyframe_path(jobs / job_id / "keyframes", 4), ns=(10**18, 10**18))
        elif len(received) == 16:  # the same scene rewritten
            draw_keyframe(jobs, job_id, 5)
            finish(db, job_id)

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
    assert [n for n, _ in later].index("job", 1) == len(later) - 1  # the job is last


def test_the_stream_sends_a_scene_when_its_prompt_changes(
    client: TestClient, db: sqlite3.Connection, jobs: Path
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
            finish(db, job_id)

    scenes = [d for n, d in received[14:] if n == "scene"]
    assert [(s["number"], s["image_prompt"]) for s in scenes] == [(1, "edited")]


def test_nodes_lists_every_node_type_with_its_ports_and_params(client: TestClient) -> None:
    nodes = {node["type"]: node for node in client.get("/api/nodes").json()}

    assert list(nodes) == ["topic", "script", "agent", "review", *STEPS[1:]]
    keyframes = nodes["keyframes"]
    assert (keyframes["inputs"], keyframes["outputs"]) == (
        {"script": "Script"},
        {"images": "Images"},
    )
    assert keyframes["params"]["properties"]["provider"]["default"] == "mflux"
    providers = {provider["id"]: provider for provider in keyframes["providers"]}
    assert providers["mflux"] | {"title": ""} == {
        "id": "mflux", "title": "", "local": True, "key": None, "available": True, "live": False,
    }  # fmt: skip
    assert (providers["fal-flux"]["key"], providers["fal-flux"]["available"]) == ("FAL_KEY", False)
    assert not providers["fal-flux"]["live"]
    voices = {provider["id"]: provider["live"] for provider in nodes["voice"]["providers"]}
    assert voices == {"kokoro": False, "elevenlabs": True}
    assert nodes["assemble"]["providers"] == []
    assert keyframes["answer"] is None
    critic = nodes["agent"]
    assert (critic["inputs"], critic["outputs"]) == ({"script": "Script"}, {"notes": "Notes"})
    assert list(critic["answer"]["properties"]) == [
        "score", "weakest_scene", "notes", "pass_score", "passed",
    ]  # fmt: skip


def test_turborepo_passes_every_cloud_key_to_the_api_and_the_worker() -> None:
    turbo = json.loads((Path(__file__).parents[3] / "turbo.json").read_text())
    keys = {provider.key for provider in PROVIDERS.values() if provider.key}

    for task in ("dev", "worker"):
        assert keys <= set(turbo["tasks"][task]["passThroughEnv"])


def test_templates_lists_the_explainer_reel_first(client: TestClient) -> None:
    templates = client.get("/api/workflows/templates").json()

    assert [template["id"] for template in templates] == ["explainer-reel", "explainer-with-critic"]
    workflow = templates[0]["workflow"]
    assert [node["id"] for node in workflow["nodes"]] == ["topic", *STEPS]
    assert {"from": "script.script", "to": "keyframes.script", "max_rounds": None} in (
        workflow["edges"]
    )


def test_the_critic_template_loops_reviews_and_checks_clean(client: TestClient) -> None:
    critic = client.get("/api/workflows/templates").json()[1]["workflow"]

    assert {"from": "critic.notes", "to": "script.notes", "max_rounds": 3} in critic["edges"]
    agent = next(node for node in critic["nodes"] if node["id"] == "critic")
    assert agent["params"]["pass_score"] == 9  # above the 8 it usually gives, so the notes go back
    takers = {edge["to"] for edge in critic["edges"] if edge["from"] == "review.script"}
    assert {f"{step}.script" for step in ("keyframes", "voice", "assemble")} <= takers
    answer = client.post("/api/workflows/check", json=critic).json()
    assert (answer["problems"], answer["unmeasured"], answer["unused"]) == ([], [], [])
    providers = [node["params"].get("provider") for node in critic["nodes"]]
    local = {name for name, provider in PROVIDERS.items() if provider.local}
    assert set(filter(None, providers)) <= local


def explainer() -> dict[str, Any]:
    return template().model_dump(mode="json", by_alias=True)


def test_a_job_can_run_its_own_workflow(client: TestClient, db: sqlite3.Connection) -> None:
    workflow = explainer()
    workflow["name"] = "Two takes"
    workflow["nodes"][2]["id"] = "drawn"
    workflow["edges"] = [
        {key: value.replace("keyframes.", "drawn.") for key, value in edge.items() if value}
        for edge in workflow["edges"]
    ]

    job = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow}).json()

    assert [step["name"] for step in job["steps"]] == ["script", "drawn", *STEPS[2:]]
    assert json.loads(store.get_workflow(db, job["id"]) or "")["name"] == "Two takes"


@pytest.mark.parametrize(
    ("change", "detail"),
    [
        (
            lambda w: w["edges"].pop(),
            "Input assemble.words (Words) is not connected; add an edge from a Words output.",
        ),
        (
            lambda w: w["edges"].append({"from": "voice.audio", "to": "depth.images"}),
            "Edge voice.audio → depth.images joins Audio to Images; "
            "an edge must join ports of the same type.",
        ),
        (
            lambda w: w["nodes"][2]["params"].update(provider="fal-flux"),
            "Node 'keyframes' (keyframes): The fal-flux provider needs FAL_KEY, which is not set. "
            "Add it to .env (see .env.example) or choose a local provider.",
        ),
    ],
)
def test_an_invalid_workflow_is_422_with_one_line(
    client: TestClient, change: Callable[[Any], object], detail: str
) -> None:
    workflow = explainer()
    change(workflow)

    response = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow})

    assert response.status_code == 422
    assert response.json() == {"detail": detail}


def test_the_stream_sends_every_node_with_the_topic_input(
    client: TestClient, db: sqlite3.Connection
) -> None:
    job_id = create(client)
    store.update_node(db, job_id, "script", status="done", seconds=2.5, peak_memory_mb=900)
    store.finish_job(db, job_id, "failed")

    nodes = [data for name, data in read_events(client, job_id, nodes=True) if name == "node"]

    assert [node["id"] for node in nodes] == ["topic", *STEPS]
    assert nodes[1] == {
        "id": "script", "type": "script", "status": "done", "scenes_done": 0,
        "scenes_total": None, "seconds": 2.5, "peak_memory_mb": 900, "error": None, "round": None,
    }  # fmt: skip


def test_a_workflow_keeps_its_voice_when_the_request_names_none(
    client: TestClient, db: sqlite3.Connection, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    workflow = explainer()
    workflow["nodes"][4]["params"] = {"provider": "elevenlabs"}

    job_id = client.post("/api/jobs", json={"topic": TOPIC, "workflow": workflow}).json()["id"]

    claimed = store.claim(db)
    assert claimed is not None and claimed["id"] == job_id
    chosen = job_workflow_for(
        TOPIC, parse(claimed["definition"]), JobProviders.model_validate_json(claimed["providers"])
    )
    assert chosen.node("voice").params["provider"] == "elevenlabs"


def test_a_job_shows_the_workflow_it_runs_with_its_topic_and_voice(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    job_id = create(client, providers={"voice": "elevenlabs"})

    workflow = client.get(f"/api/jobs/{job_id}/workflow").json()

    params = {node["id"]: node["params"] for node in workflow["nodes"]}
    assert list(params) == ["topic", *STEPS]
    assert params["topic"] == {"text": TOPIC}
    assert params["voice"] == {"provider": "elevenlabs"}
    assert {"from": "topic.topic", "to": "script.topic", "max_rounds": None} in workflow["edges"]


def test_a_job_shows_its_own_workflow(client: TestClient) -> None:
    job_id = create(client, workflow={**explainer(), "name": "Two takes"})

    assert client.get(f"/api/jobs/{job_id}/workflow").json()["name"] == "Two takes"


def test_the_workflow_of_a_job_whose_key_was_removed_is_409_with_one_line(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(KEY_VARIABLE, "test-key")
    job_id = create(client, providers={"voice": "elevenlabs"})
    monkeypatch.delenv(KEY_VARIABLE)

    response = client.get(f"/api/jobs/{job_id}/workflow")

    assert response.status_code == 409
    assert KEY_VARIABLE in response.json()["detail"]


def test_the_workflow_of_an_unknown_job_is_404(client: TestClient) -> None:
    assert client.get("/api/jobs/nope/workflow").status_code == 404
