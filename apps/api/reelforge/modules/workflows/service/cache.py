from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from reelforge.modules.steps import read_metrics, read_script
from reelforge.modules.workflows.domain.graph import Loop, Node
from reelforge.modules.workflows.domain.node_types import NODE_TYPES, SCENE_PORTS
from reelforge.modules.workflows.infra import frame_rounds, rounds
from reelforge.modules.workflows.infra.hashing import digest, set_params
from reelforge.modules.workflows.service.context import Job


@dataclass(frozen=True)
class Check:
    hit: bool
    key: str
    adopted: bool
    scenes: int


def scene_count(inputs: Mapping[str, Path]) -> int:
    return len(read_script(inputs["script"]).scenes) if "script" in inputs else 0


def check(job: Job, node: Node) -> Check:
    kind = NODE_TYPES[node.type]
    inputs = job.inputs(node)
    key = digest(
        {
            "type": node.type,
            "params": set_params(node),
            "inputs": {port: job.hasher.folder(folder) for port, folder in inputs.items()},
        }
    )
    scenes = scene_count(inputs) if kind.suffix else 0
    entry: dict[str, Any] = read_metrics(job.folder)["steps"].get(node.id, {})
    written = all((job.folder / node.id / name).exists() for name in kind.outputs_for(scenes))
    done = entry.get("status") == "done" and written
    adopted = done and "key" not in entry
    return Check(done and (adopted or entry["key"] == key), key, adopted, scenes)


def scene_keys(job: Job, node: Node, scenes: int) -> list[str]:
    kind = NODE_TYPES[node.type]
    inputs = job.inputs(node)
    if not scenes:
        return []
    script = read_script(inputs["script"])
    keys = []
    for number in range(1, scenes + 1):
        slices: dict[str, Any] = {}
        for port, folder in inputs.items():
            port_type = kind.inputs[port]
            if port_type == "Script":
                scene = script.scenes[number - 1].model_dump(mode="json")
                slices[port] = [script.topic, script.character, script.style, scene]
            elif port_type in SCENE_PORTS:
                slices[port] = job.hasher.folder(folder, f"scene-{number:02d}.*")
            else:
                slices[port] = job.hasher.folder(folder)
        keys.append(digest({"type": node.type, "params": set_params(node), "inputs": slices}))
    return keys


def loop_key(job: Job, loop: Loop) -> str:
    writer, critic = job.workflow.node(loop.writer), job.workflow.node(loop.critic)
    inputs = job.inputs(writer)
    return digest(
        {
            "loop": [[node.type, set_params(node)] for node in (writer, critic)],
            "max_rounds": loop.max_rounds,
            "inputs": {port: job.hasher.folder(folder) for port, folder in inputs.items()},
        }
    )


def frame_loop_hit(job: Job, loop: Loop) -> bool:
    state = frame_rounds.read_state(job.folder / loop.critic)
    return (
        state is not None
        and state.ended
        and state.max_rounds == loop.max_rounds
        and all(check(job, job.workflow.node(id)).hit for id in (loop.writer, loop.critic))
    )


def loop_hit(job: Job, loop: Loop) -> bool:
    if job.workflow.node(loop.writer).type == "keyframes":
        return frame_loop_hit(job, loop)
    state = rounds.read_state(job.folder / loop.critic)
    outputs = [
        job.folder / node_id / name
        for node_id in (loop.writer, loop.critic)
        for name in NODE_TYPES[job.workflow.node(node_id).type].files
    ]
    return (
        state is not None
        and state.ended is not None
        and state.key == loop_key(job, loop)
        and all(path.exists() for path in outputs)
    )
