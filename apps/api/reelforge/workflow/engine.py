"""The scheduler and the input-hash cache (docs/architecture/pipeline.md › Scheduler, Cache).

Nodes run one at a time in the order of `model.order`; the model manager keeps a model loaded while
the next node that runs uses the same one. A node is skipped when `metrics.json` records it `done`
under the cache key it has now (its type, params and the hashes of its input folders) and all its
outputs exist. A per-scene node that runs again first deletes only the scenes whose own key changed,
then fills in the missing ones, so regenerating a scene or resuming a killed job redoes only what
changed.

A critic loop (`workflow.loop`) is cached as one unit: its key is the writer's and critic's types
and params, the round limit and the writer's inputs; its rounds are kept until the key changes.
"""

import hashlib
import json
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from reelforge.pipeline.agent import ANSWER_FILE, read_answer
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
from reelforge.pipeline.script import Feedback, read_script, write_script
from reelforge.workflow import loop as rounds_on_disk
from reelforge.workflow import review
from reelforge.workflow.loop import Measured, Round
from reelforge.workflow.model import (
    Loop,
    Node,
    Workflow,
    WorkflowError,
    loops,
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


def loop_key(workflow: Workflow, loop: Loop, job_dir: Path, hasher: Hasher) -> str:
    writer, critic = workflow.node(loop.writer), workflow.node(loop.critic)
    inputs = input_folders(workflow, writer, job_dir)
    return digest(
        {
            "loop": [[node.type, set_params(node)] for node in (writer, critic)],
            "max_rounds": loop.max_rounds,
            "inputs": {port: hasher.folder(folder) for port, folder in inputs.items()},
        }
    )


def loop_hit(workflow: Workflow, loop: Loop, job_dir: Path, hasher: Hasher) -> bool:
    """Whether the loop ended under the key it has now and the script and answer it kept exist."""
    state = rounds_on_disk.read_state(job_dir / loop.critic)
    outputs = [
        job_dir / node_id / name
        for node_id in (loop.writer, loop.critic)
        for name in NODE_TYPES[workflow.node(node_id).type].files
    ]
    return (
        state is not None
        and state.ended is not None
        and state.key == loop_key(workflow, loop, job_dir, hasher)
        and all(path.exists() for path in outputs)
    )


def loop_of(workflow: Workflow) -> dict[str, Loop]:
    """The loop each writer and critic is in, by node id."""
    return {node_id: loop for loop in loops(workflow) for node_id in (loop.writer, loop.critic)}


def plan(workflow: Workflow, job_dir: Path) -> dict[str, bool]:
    """Each node id and whether it is finished: a cache hit whose upstream nodes are all hits."""
    hasher = Hasher()
    in_loop = loop_of(workflow)
    finished: dict[str, bool] = {}
    for node in order(workflow):
        upstream = all(finished[source] for source in workflow.inputs(node).values())
        loop = in_loop.get(node.id)
        # A node is checked only after its inputs: a node after a missing script cannot be hashed.
        if not upstream:
            finished[node.id] = False
        elif loop is not None:
            finished[node.id] = loop_hit(workflow, loop, job_dir, hasher)
        else:
            finished[node.id] = check(workflow, node, job_dir, hasher).hit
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
    on_round: Callable[[str, int], None] = lambda node_id, number: None,
) -> Path | None:
    """Run every node that is not finished; return the final video, if the workflow makes one.

    `on_node` is called as a node that runs starts (no metrics) and ends. A finished node is
    skipped without loading its model; `on_node` gets its recorded metrics once, since a node can
    turn out finished only after an earlier node ran (a job from before workflows gains `topic`).
    `on_scenes` gets the number of finished scenes of a per-scene node as it starts, which is not 0
    for a resumed one, and after every scene. `on_round` gets the round a loop's writer and critic
    are in as it starts, and the number of rounds once the loop has ended.

    A review whose script is not approved raises `review.AwaitingReview` before it starts, after
    the model is released; approving the script and running again goes on from that review.
    """
    for node in workflow.of_type("topic"):
        if not node.params["text"].strip():
            raise WorkflowError(f"Node '{node.id}' has no topic. Pass a topic to run the workflow.")
    factories = {**default_providers(), **(providers or {})}
    job_dir.mkdir(parents=True, exist_ok=True)
    write_atomic(job_dir / WORKFLOW_FILE, workflow.model_dump_json(by_alias=True, indent=2) + "\n")
    hasher = Hasher()
    loaded = Loaded()
    plan_order = order(workflow)
    in_loop = loop_of(workflow)
    try:
        for number, node in enumerate(plan_order, start=1):
            prefix = f"[{number}/{len(plan_order)}] {node.id}"
            loop = in_loop.get(node.id)
            if loop is not None:
                # The writer runs the whole loop; its critic, ordered after it, is then finished.
                if node.id == loop.writer:
                    callbacks = Callbacks(report, on_node, on_round)
                    run_loop(workflow, loop, job_dir, hasher, factories, loaded, callbacks)
                continue
            state = check(workflow, node, job_dir, hasher)
            if not state.hit and node.type == "review":
                script = input_folders(workflow, node, job_dir)["script"]
                if not review.approved(script, job_dir / node.id):
                    report(f"{prefix} waits for the script to be approved")
                    raise review.AwaitingReview(node.id)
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


@dataclass(frozen=True)
class Callbacks:
    report: Callable[[str], None]
    on_node: Callable[[str, StepMetrics | None], None]
    on_round: Callable[[str, int], None]


def run_loop(
    workflow: Workflow,
    loop: Loop,
    job_dir: Path,
    hasher: Hasher,
    factories: Mapping[str, Callable[[], Any]],
    loaded: Loaded,
    callbacks: Callbacks,
) -> None:
    """Writer, then critic, round after round until a round passes or the limit is reached.

    A finished loop is skipped. Otherwise the rounds recorded under the loop's key are kept and the
    loop goes on from the next one; both nodes keep one model load across the rounds.
    """
    writer, critic = workflow.node(loop.writer), workflow.node(loop.critic)
    nodes = (writer, critic)
    critic_dir = job_dir / critic.id
    name = f"{writer.id} ⇄ {critic.id}"
    if loop_hit(workflow, loop, job_dir, hasher):
        recorded = read_metrics(job_dir)["steps"]
        scores = rounds_on_disk.read_state(critic_dir)
        for node in nodes:
            entry = recorded[node.id]
            callbacks.on_node(node.id, StepMetrics("done", entry["seconds"], entry["peak_bytes"]))
            callbacks.on_round(node.id, len(scores.scores) if scores else 0)
        callbacks.report(f"{name} already done")
        return
    key = loop_key(workflow, loop, job_dir, hasher)
    rounds = rounds_on_disk.start(critic_dir, key, loop.max_rounds)
    state = rounds_on_disk.LoopState(key=key, max_rounds=loop.max_rounds)
    for node in nodes:
        annotate(job_dir, node.id, status="running", key=None)
    while rounds_on_disk.ending(rounds, loop.max_rounds) is None:
        number = len(rounds) + 1
        callbacks.report(f"{name} round {number} of {loop.max_rounds}")
        last = rounds[-1].answer if rounds else None
        feedback = Feedback(rounds[-1].script, last.score, last.notes) if last is not None else None
        measured: dict[str, Measured] = {}
        for node in nodes:
            callbacks.on_round(node.id, number)
        for node in nodes:
            callbacks.on_node(node.id, None)
            given = feedback if node is writer else None
            step = node_step(workflow, node, job_dir, factories, no_progress, given)
            metrics = run_step(step, job_dir, loaded)
            measured[node.id] = Measured(seconds=metrics.seconds, peak_bytes=metrics.peak_bytes)
        answer = read_answer(critic_dir)
        rounds.append(
            Round(script=read_script(job_dir / writer.id), answer=answer, metrics=measured)
        )
        rounds_on_disk.record(critic_dir, state, rounds)
        callbacks.report(f"{name} round {number}: {answer.score} of 10")
    finish_loop(job_dir, loop, state, rounds, callbacks)


def finish_loop(
    job_dir: Path,
    loop: Loop,
    state: rounds_on_disk.LoopState,
    rounds: list[Round],
    callbacks: Callbacks,
) -> None:
    """Put the kept round's script and answer in place and record the loop as ended."""
    kept = rounds_on_disk.kept(rounds)
    chosen = rounds[kept - 1]
    write_script(chosen.script, job_dir / loop.writer)
    answer = chosen.answer.model_dump_json(indent=2) + "\n"
    write_atomic(job_dir / loop.critic / ANSWER_FILE, answer)
    ended = rounds_on_disk.ending(rounds, loop.max_rounds)
    scores = [item.answer.score for item in rounds]
    rounds_on_disk.write_state(
        job_dir / loop.critic,
        state.model_copy(update={"scores": scores, "ended": ended, "kept": kept}),
    )
    for node_id in (loop.writer, loop.critic):
        measured = [item.metrics[node_id] for item in rounds]
        seconds = round(sum(item.seconds for item in measured), 1)
        peak = max(item.peak_bytes for item in measured)
        annotate(job_dir, node_id, status="done", seconds=seconds, peak_bytes=peak, key=state.key)
        callbacks.on_node(node_id, StepMetrics("done", seconds, peak))
        callbacks.on_round(node_id, len(rounds))
    name = f"{loop.writer} ⇄ {loop.critic}"
    callbacks.report(f"{name} ended ({ended}) after {len(rounds)} rounds; kept round {kept}")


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
    feedback: Feedback | None = None,
) -> Step[Any]:
    kind = NODE_TYPES[node.type]
    params = kind.params.model_validate(node.params)
    model = kind.model(params)
    context = NodeContext(
        job_dir / node.id,
        input_folders(workflow, node, job_dir),
        params,
        factories,
        on_scene,
        feedback,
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
