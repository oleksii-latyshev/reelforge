from dataclasses import dataclass

from reelforge.modules.steps import (
    ANSWER_FILE,
    Feedback,
    StepMetrics,
    annotate,
    no_progress,
    read_answer,
    read_metrics,
    read_script,
    run_step,
    write_atomic,
    write_script,
)
from reelforge.modules.workflows.domain.graph import Loop
from reelforge.modules.workflows.infra import rounds as on_disk
from reelforge.modules.workflows.infra.rounds import Measured, Round
from reelforge.modules.workflows.service.cache import loop_hit, loop_key
from reelforge.modules.workflows.service.context import Attempt, Job, Progress, Run
from reelforge.modules.workflows.service.runners import node_step


@dataclass
class LoopRecord:
    loop: Loop
    state: on_disk.LoopState
    rounds: list[Round]


def skip_finished_loop(job: Job, loop: Loop, run: Run) -> None:
    progress = run.progress
    recorded = read_metrics(job.folder)["steps"]
    scores = on_disk.read_state(job.folder / loop.critic)
    for node_id in (loop.writer, loop.critic):
        entry = recorded[node_id]
        progress.on_node(node_id, StepMetrics("done", entry["seconds"], entry["peak_bytes"]))
        progress.on_round(node_id, len(scores.scores) if scores else 0)
    progress.report(f"{loop.writer} ⇄ {loop.critic} already done")


def run_round(job: Job, record: LoopRecord, run: Run) -> None:
    progress = run.progress
    loop, rounds = record.loop, record.rounds
    name = f"{loop.writer} ⇄ {loop.critic}"
    number = len(rounds) + 1
    progress.report(f"{name} round {number} of {loop.max_rounds}")
    last = rounds[-1].answer if rounds else None
    feedback = Feedback(rounds[-1].script, last.score, last.notes) if last is not None else None
    measured: dict[str, Measured] = {}
    for node_id in (loop.writer, loop.critic):
        progress.on_round(node_id, number)
    for node_id in (loop.writer, loop.critic):
        progress.on_node(node_id, None)
        given = feedback if node_id == loop.writer else None
        step = node_step(
            job, job.workflow.node(node_id), run.factories, Attempt(no_progress, given)
        )
        metrics = run_step(step, job.folder, run.loaded)
        measured[node_id] = Measured(seconds=metrics.seconds, peak_bytes=metrics.peak_bytes)
    answer = read_answer(job.folder / loop.critic)
    script = read_script(job.folder / loop.writer)
    rounds.append(Round(script=script, answer=answer, metrics=measured))
    on_disk.record(job.folder / loop.critic, record.state, rounds)
    progress.report(f"{name} round {number}: {answer.score} of 10")


def run_loop(job: Job, loop: Loop, run: Run) -> None:
    if loop_hit(job, loop):
        skip_finished_loop(job, loop, run)
        return
    key = loop_key(job, loop)
    rounds = on_disk.start(job.folder / loop.critic, key, loop.max_rounds)
    record = LoopRecord(loop, on_disk.LoopState(key=key, max_rounds=loop.max_rounds), rounds)
    for node_id in (loop.writer, loop.critic):
        annotate(job.folder, node_id, status="running", key=None)
    while on_disk.ending(rounds, loop.max_rounds) is None:
        run_round(job, record, run)
    finish_loop(job, record, run.progress)


def finish_loop(job: Job, record: LoopRecord, progress: Progress) -> None:
    loop, rounds = record.loop, record.rounds
    kept = on_disk.kept(rounds)
    chosen = rounds[kept - 1]
    write_script(chosen.script, job.folder / loop.writer)
    answer = chosen.answer.model_dump_json(indent=2) + "\n"
    write_atomic(job.folder / loop.critic / ANSWER_FILE, answer)
    ended = on_disk.ending(rounds, loop.max_rounds)
    scores = [item.answer.score for item in rounds]
    on_disk.write_state(
        job.folder / loop.critic,
        record.state.model_copy(update={"scores": scores, "ended": ended, "kept": kept}),
    )
    for node_id in (loop.writer, loop.critic):
        measured = [item.metrics[node_id] for item in rounds]
        seconds = round(sum(item.seconds for item in measured), 1)
        peak = max(item.peak_bytes for item in measured)
        annotate(
            job.folder,
            node_id,
            status="done",
            seconds=seconds,
            peak_bytes=peak,
            key=record.state.key,
        )
        progress.on_node(node_id, StepMetrics("done", seconds, peak))
        progress.on_round(node_id, len(rounds))
    name = f"{loop.writer} ⇄ {loop.critic}"
    progress.report(f"{name} ended ({ended}) after {len(rounds)} rounds; kept round {kept}")
