from dataclasses import dataclass

from reelforge.modules.steps import (
    FrameTurn,
    FrameVerdict,
    StepMetrics,
    annotate,
    best,
    drawing_seed,
    keyframe_path,
    read_metrics,
    read_script,
    run_step,
    summary,
    take_of,
    write_answer,
)
from reelforge.modules.workflows.domain.graph import Loop, Node
from reelforge.modules.workflows.infra import frame_rounds as on_disk
from reelforge.modules.workflows.infra.hashing import digest, set_params
from reelforge.modules.workflows.infra.rounds import Measured
from reelforge.modules.workflows.service.cache import (
    check,
    frame_loop_hit,
    scene_count,
    scene_keys,
)
from reelforge.modules.workflows.service.context import Attempt, Job, Judging, Run
from reelforge.modules.workflows.service.runners import node_step
from reelforge.modules.workflows.service.scenes import prepare, scene_counter


@dataclass(frozen=True)
class FrameLoop:
    job: Job
    loop: Loop
    run: Run
    state: on_disk.FrameLoopState

    @property
    def writer(self) -> Node:
        return self.job.workflow.node(self.loop.writer)

    @property
    def critic(self) -> Node:
        return self.job.workflow.node(self.loop.critic)

    @property
    def name(self) -> str:
        return f"{self.loop.writer} ⇄ {self.loop.critic}"


def run_frame_loop(job: Job, loop: Loop, run: Run) -> None:
    if frame_loop_hit(job, loop):
        skip_finished(job, loop, run)
        return
    writer, critic = job.workflow.node(loop.writer), job.workflow.node(loop.critic)
    scenes = scene_count(job.inputs(writer))
    prepare(job, writer, scenes)
    annotate(job.folder, critic.id, status="running", key=None)
    keys = [
        digest({"frame": key, "critic": set_params(critic)})
        for key in scene_keys(job, writer, scenes)
    ]
    state = on_disk.start(job.folder / critic.id, keys, loop.max_rounds)
    frames = FrameLoop(job, loop, run, state)
    on_disk.write_state(job.folder / critic.id, state)
    keep_settled(frames)
    while turns := open_turns(frames):
        run_round(frames, turns)
        keep_settled(frames)
    finish(frames)


def skip_finished(job: Job, loop: Loop, run: Run) -> None:
    recorded = read_metrics(job.folder)["steps"]
    for node_id in (loop.writer, loop.critic):
        entry = recorded[node_id]
        run.progress.on_node(node_id, StepMetrics("done", entry["seconds"], entry["peak_bytes"]))
    run.progress.report(f"{loop.writer} ⇄ {loop.critic} already done")


def open_turns(frames: FrameLoop) -> list[FrameTurn]:
    script = read_script(frames.job.inputs(frames.writer)["script"])
    take = take_of(frames.job.folder, frames.writer.id)
    turns = []
    for number, scene in enumerate(frames.state.scenes, start=1):
        if not scene.settled(frames.loop.max_rounds):
            next_round = len(scene.verdicts) + 1
            seed = drawing_seed(script.scenes[number - 1].seed, take, next_round)
            turns.append(FrameTurn(number, next_round, seed))
    return turns


def run_round(frames: FrameLoop, turns: list[FrameTurn]) -> None:
    progress, state = frames.run.progress, frames.state
    drawn, judged = (frames.job.folder / node.id for node in (frames.writer, frames.critic))
    number = max(turn.round for turn in turns)
    progress.report(f"{frames.name} round {number} of {frames.loop.max_rounds}")
    for node in (frames.writer, frames.critic):
        progress.on_round(node.id, number)
    for turn in turns:
        frame = keyframe_path(drawn, turn.scene)
        if frame.exists() and on_disk.is_judged(judged, state.scenes[turn.scene - 1], frame):
            frame.unlink()
    if any(not keyframe_path(drawn, turn.scene).exists() for turn in turns):
        on_scenes = progress.on_scenes
        on_scene = scene_counter(frames.writer, frames.job.folder, len(state.scenes), on_scenes)
        seeds = {turn.scene: turn.seed for turn in turns}
        run_measured(frames, frames.writer, Attempt(on_scene, seeds=seeds))

    def on_verdict(verdict: FrameVerdict) -> None:
        on_disk.record(judged, state, verdict, keyframe_path(drawn, verdict.scene))

    run_measured(frames, frames.critic, Attempt(judging=Judging(turns, on_verdict)))
    failed = [turn.scene for turn in turns if not state.scenes[turn.scene - 1].verdicts[-1].passed]
    result = f"weak scenes {', '.join(map(str, failed))}" if failed else "every frame passed"
    progress.report(f"{frames.name} round {number}: {result}")


def run_measured(frames: FrameLoop, node: Node, attempt: Attempt) -> None:
    job, run, state = frames.job, frames.run, frames.state
    run.progress.on_node(node.id, None)
    metrics = run_step(node_step(job, node, run.factories, attempt), job.folder, run.loaded)
    before = state.metrics.get(node.id, Measured(seconds=0, peak_bytes=0))
    state.metrics[node.id] = Measured(
        seconds=round(before.seconds + metrics.seconds, 1),
        peak_bytes=max(before.peak_bytes, metrics.peak_bytes),
    )
    on_disk.write_state(job.folder / frames.critic.id, state)


def keep_settled(frames: FrameLoop) -> None:
    drawn, judged = (frames.job.folder / node.id for node in (frames.writer, frames.critic))
    for number, scene in enumerate(frames.state.scenes, start=1):
        if scene.settled(frames.loop.max_rounds):
            on_disk.keep_best(judged, scene, keyframe_path(drawn, number))


def finish(frames: FrameLoop) -> None:
    job, state, progress = frames.job, frames.state, frames.run.progress
    folder = job.folder / frames.critic.id
    kept = [best(scene.verdicts) for scene in state.scenes]
    write_answer(summary(kept), folder)
    on_disk.write_state(folder, state.model_copy(update={"ended": True}))
    for node in (frames.writer, frames.critic):
        measured = state.metrics.get(node.id, Measured(seconds=0, peak_bytes=0))
        annotate(
            job.folder,
            node.id,
            status="done",
            seconds=measured.seconds,
            peak_bytes=measured.peak_bytes,
            key=check(job, node).key,
        )
        progress.on_node(node.id, StepMetrics("done", measured.seconds, measured.peak_bytes))
    redrawn = sum(verdict.round > 1 for verdict in kept)
    weak = sum(not verdict.passed for verdict in kept)
    progress.report(f"{frames.name} ended: {redrawn} scenes replaced, {weak} still weak")
