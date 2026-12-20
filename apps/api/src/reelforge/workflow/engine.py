"""The scheduler and the input-hash cache (docs/architecture/pipeline.md › Scheduler, Cache).

Nodes run one at a time in the order of `model.order`; the model manager keeps a model loaded while
the next node that runs uses the same one. A node is skipped when `metrics.json` records it `done`
under the cache key it has now (its type, params and the hashes of its input folders) and all its
outputs exist. A per-scene node that runs again first deletes only the scenes whose own key changed,
then fills in the missing ones, so regenerating a scene or resuming a killed job redoes only what
changed.
"""

import hashlib
import json
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from reelforge.pipeline.files import OnScene, no_progress, write_atomic
from reelforge.pipeline.manager import (
    GB,
    PEAK_LIMIT,
    Loaded,
    NoModel,
    Step,
    StepMetrics,
    annotate,
    read_metrics,
    run_step,
)
from reelforge.pipeline.script import read_script
from reelforge.workflow.model import (
    Node,
    Workflow,
    WorkflowError,
    back_edge,
    order,
    parse,
    template,
)
from reelforge.workflow.nodes import NODE_TYPES, PROVIDERS, SCENE_PORTS, NodeContext

WORKFLOW_FILE = "workflow.json"

# Provider factories by id (`nodes.PROVIDERS`); a run may replace some, as tests do with fakes.
Providers = Mapping[str, Callable[[], Any]]


def default_providers() -> dict[str, Callable[[], Any]]:
    return {name: provider.make for name, provider in PROVIDERS.items()}


class Hasher:
    """SHA-256 of files and folders, each file read once per (size, modification time)."""

    def __init__(self) -> None:
        self.files: dict[tuple[Path, int, int], str] = {}

    def file(self, path: Path) -> str:
        stat = path.stat()
        stamp = (path, stat.st_size, stat.st_mtime_ns)
        if stamp not in self.files:
            digest = hashlib.sha256()
            with path.open("rb") as data:
                for chunk in iter(lambda: data.read(1 << 20), b""):
                    digest.update(chunk)
            self.files[stamp] = digest.hexdigest()
        return self.files[stamp]

    def folder(self, folder: Path, pattern: str = "*") -> str:
        """The hash of every finished file in `folder` whose name matches `pattern`."""
        files = sorted(
            path for path in folder.glob(pattern) if path.is_file() and ".tmp" not in path.suffixes
        )
        return digest({path.name: self.file(path) for path in files})


def set_params(node: Node) -> dict[str, Any]:
    """The params without empty texts: an unset text does nothing, so a param added later leaves the
    keys of finished jobs as they were."""
    return {name: value for name, value in node.params.items() if value != ""}


def digest(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


@dataclass(frozen=True)
class Check:
    hit: bool
    key: str
    # Recorded `done` before the engine kept keys (a job from before Stage 10).
    adopted: bool
    scenes: int


def input_folders(workflow: Workflow, node: Node, job_dir: Path) -> dict[str, Path]:
    return {port: job_dir / source for port, source in workflow.inputs(node).items()}


def scene_count(inputs: Mapping[str, Path]) -> int:
    return len(read_script(inputs["script"]).scenes) if "script" in inputs else 0


def check(workflow: Workflow, node: Node, job_dir: Path, hasher: Hasher) -> Check:
    """Whether the node's outputs are current; its inputs must be current already."""
    kind = NODE_TYPES[node.type]
    inputs = input_folders(workflow, node, job_dir)
    key = digest(
        {
            "type": node.type,
            "params": set_params(node),
            "inputs": {port: hasher.folder(folder) for port, folder in inputs.items()},
        }
    )
    scenes = scene_count(inputs) if kind.suffix else 0
    entry: dict[str, Any] = read_metrics(job_dir)["steps"].get(node.id, {})
    written = all((job_dir / node.id / name).exists() for name in kind.outputs_for(scenes))
    done = entry.get("status") == "done" and written
    adopted = done and "key" not in entry
    return Check(done and (adopted or entry["key"] == key), key, adopted, scenes)


def scene_keys(
    workflow: Workflow, node: Node, job_dir: Path, scenes: int, hasher: Hasher
) -> list[str]:
    """One key per scene: the node's type and params and that scene's slice of every input."""
    kind = NODE_TYPES[node.type]
    inputs = input_folders(workflow, node, job_dir)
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
                slices[port] = hasher.folder(folder, f"scene-{number:02d}.*")
            else:
                slices[port] = hasher.folder(folder)
        keys.append(digest({"type": node.type, "params": set_params(node), "inputs": slices}))
    return keys


def plan(workflow: Workflow, job_dir: Path) -> dict[str, bool]:
    """Each node id and whether it is finished: a cache hit whose upstream nodes are all hits."""
    hasher = Hasher()
    finished: dict[str, bool] = {}
    for node in order(workflow):
        upstream = all(finished[source] for source in workflow.inputs(node).values())
        finished[node.id] = upstream and check(workflow, node, job_dir, hasher).hit
    return finished


def prepare(workflow: Workflow, node: Node, job_dir: Path, scenes: int, hasher: Hasher) -> None:
    """Before a per-scene node runs: delete the scenes whose key changed and record the new keys.

    A step skips scenes whose file exists, so a scene is redone exactly when it is deleted here.
    Scenes recorded before keys existed are kept, as resume always did.
    """
    kind = NODE_TYPES[node.type]
    folder = job_dir / node.id
    keys = scene_keys(workflow, node, job_dir, scenes, hasher) if kind.suffix else None
    recorded = read_metrics(job_dir)["steps"].get(node.id, {}).get("scene_keys")
    if keys is not None and folder.exists():
        for path in folder.glob("scene-*"):
            number = int(path.name[6:8]) if path.name[6:8].isdigit() else 0
            changed = recorded is not None and (
                number > len(recorded) or recorded[number - 1] != keys[number - 1]
            )
            if number > scenes or changed:
                path.unlink()
    # `running` until it ends: a node killed mid-run is never taken for finished.
    annotate(job_dir, node.id, status="running", key=None, scene_keys=keys)


def run_workflow(
    workflow: Workflow,
    job_dir: Path,
    providers: Providers | None = None,
    report: Callable[[str], None] = print,
    on_node: Callable[[str, StepMetrics | None], None] = lambda node_id, metrics: None,
    on_scenes: Callable[[str, int], None] = lambda node_id, done: None,
) -> Path | None:
    """Run every node that is not finished; return the final video, if the workflow makes one.

    `on_node` is called as a node that runs starts (no metrics) and ends. A finished node is
    skipped without loading its model; `on_node` gets its recorded metrics once, since a node can
    turn out finished only after an earlier node ran (a job from before workflows gains `topic`).
    `on_scenes` gets the number of finished scenes of a per-scene node as it starts, which is not 0
    for a resumed one, and after every scene.
    """
    back = back_edge(workflow)
    if back:
        raise WorkflowError(back.message)
    for node in workflow.of_type("topic"):
        if not node.params["text"].strip():
            raise WorkflowError(f"Node '{node.id}' has no topic. Pass a topic to run the workflow.")
    factories = {**default_providers(), **(providers or {})}
    job_dir.mkdir(parents=True, exist_ok=True)
    write_atomic(job_dir / WORKFLOW_FILE, workflow.model_dump_json(by_alias=True, indent=2) + "\n")
    hasher = Hasher()
    loaded = Loaded()
    plan_order = order(workflow)
    try:
        for number, node in enumerate(plan_order, start=1):
            prefix = f"[{number}/{len(plan_order)}] {node.id}"
            state = check(workflow, node, job_dir, hasher)
            if state.hit:
                if state.adopted:
                    per_scene = NODE_TYPES[node.type].suffix is not None
                    keys = scene_keys(workflow, node, job_dir, state.scenes, hasher)
                    annotate(
                        job_dir, node.id, key=state.key, scene_keys=keys if per_scene else None
                    )
                recorded = read_metrics(job_dir)["steps"][node.id]
                on_node(node.id, StepMetrics("done", recorded["seconds"], recorded["peak_bytes"]))
                report(f"{prefix} already done")
                continue
            report(prefix)
            on_node(node.id, None)
            prepare(workflow, node, job_dir, state.scenes, hasher)
            on_scene = scene_counter(node, job_dir, state.scenes, on_scenes)
            on_scene()
            step = node_step(workflow, node, job_dir, factories, on_scene)
            metrics = run_step(step, job_dir, loaded)
            annotate(job_dir, node.id, key=state.key)
            on_node(node.id, metrics)
            report(
                f"{prefix} done in {metrics.seconds:.1f} s, peak {metrics.peak_bytes / GB:.1f} GB"
            )
            if metrics.peak_bytes > PEAK_LIMIT:
                report(f"{prefix} went over the {PEAK_LIMIT / GB:.0f} GB peak-memory limit")
    finally:
        loaded.release()
    return video_file(workflow, job_dir)


def scene_counter(
    node: Node, job_dir: Path, scenes: int, on_scenes: Callable[[str, int], None]
) -> OnScene:
    """Reports how many of the node's scenes are on disk; nothing for a node without scenes."""
    if NODE_TYPES[node.type].suffix is None:
        return no_progress
    files = [job_dir / node.id / name for name in NODE_TYPES[node.type].outputs_for(scenes)]
    return lambda: on_scenes(node.id, sum(file.exists() for file in files))


def node_step(
    workflow: Workflow,
    node: Node,
    job_dir: Path,
    factories: Mapping[str, Callable[[], Any]],
    on_scene: OnScene,
) -> Step[Any]:
    kind = NODE_TYPES[node.type]
    params = kind.params.model_validate(node.params)
    model = kind.model(params)
    context = NodeContext(
        job_dir / node.id, input_folders(workflow, node, job_dir), params, factories, on_scene
    )
    return Step(
        node.id,
        factories[model] if model is not None else NoModel,
        lambda _, loaded: kind.run(context, loaded),
        model,
    )


def job_workflow(job_dir: Path) -> Workflow:
    """The workflow a job folder ran with; a folder from before workflows ran the template."""
    path = job_dir / WORKFLOW_FILE
    if path.exists():
        return parse(path.read_text(encoding="utf-8"))
    return template()


def first_folder(workflow: Workflow, node_type: str, job_dir: Path) -> Path | None:
    """The folder of the first node of a type, such as the script the job's scenes come from."""
    nodes = workflow.of_type(node_type)
    return job_dir / nodes[0].id if nodes else None


def video_file(workflow: Workflow, job_dir: Path) -> Path | None:
    """The final video: `final.mp4` of the last node with a Video output."""
    makers = [node for node in order(workflow) if "Video" in NODE_TYPES[node.type].outputs.values()]
    return job_dir / makers[-1].id / "final.mp4" if makers else None
