from collections.abc import Callable
from pathlib import Path

from reelforge.modules.steps import OnScene, annotate, no_progress, read_metrics
from reelforge.modules.workflows.domain.graph import Node
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.service.cache import scene_keys
from reelforge.modules.workflows.service.context import Job


def prepare(job: Job, node: Node, scenes: int) -> None:
    kind = NODE_TYPES[node.type]
    folder = job.folder / node.id
    keys = scene_keys(job, node, scenes) if kind.suffix else None
    recorded = read_metrics(job.folder)["steps"].get(node.id, {}).get("scene_keys")
    if keys is not None and folder.exists():
        for path in folder.glob("scene-*"):
            number = int(path.name[6:8]) if path.name[6:8].isdigit() else 0
            changed = recorded is not None and (
                number > len(recorded) or recorded[number - 1] != keys[number - 1]
            )
            if number > scenes or changed:
                path.unlink()
    annotate(job.folder, node.id, status="running", key=None, scene_keys=keys)


def scene_counter(
    node: Node, job_dir: Path, scenes: int, on_scenes: Callable[[str, int], None]
) -> OnScene:
    if NODE_TYPES[node.type].suffix is None:
        return no_progress
    files = [job_dir / node.id / name for name in NODE_TYPES[node.type].outputs_for(scenes)]
    return lambda: on_scenes(node.id, sum(file.exists() for file in files))
