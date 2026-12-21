import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any, Literal

from fastapi.testclient import TestClient

from reelforge.modules.jobs import SqliteJobStore, domain
from reelforge.pipeline.keyframes import keyframe_path
from reelforge.pipeline.script import Scene, Script, write_script
from reelforge.workflow.model import template

TOPIC = "Why octopuses have three hearts"
STEPS = ("script", "keyframes", "depth", "voice", "subtitles", "motion", "assemble")


def create(client: TestClient, **body: object) -> str:
    response = client.post("/api/jobs", json={"topic": TOPIC, **body})
    assert response.status_code == 201
    job_id: str = response.json()["id"]
    return job_id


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


def finish(store: SqliteJobStore, job_id: str, status: Literal["done", "failed"] = "done") -> None:
    for name in STEPS:
        store.update_node(job_id, name, status="done", scenes_done=6, seconds=2.0)
    store.finish(job_id, status)


def read_events(
    client: TestClient, job_id: str, nodes: bool = False
) -> Iterator[tuple[str, dict[str, object]]]:
    with client.stream("GET", f"/api/jobs/{job_id}/events") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        name = ""
        for line in response.iter_lines():
            if line.startswith("event:"):
                name = line.removeprefix("event:").strip()
            elif line.startswith("data:") and (nodes or name != "node"):
                yield name, json.loads(line.removeprefix("data:"))


def explainer() -> dict[str, Any]:
    return template().model_dump(mode="json", by_alias=True)


def a_scene(number: int = 1, keyframe: str | None = None) -> domain.Scene:
    return domain.Scene(
        number=number,
        narration=f"Narration {number}.",
        image_prompt=f"scene {number}",
        keyframe=keyframe,
        keyframe_version=None,
    )
