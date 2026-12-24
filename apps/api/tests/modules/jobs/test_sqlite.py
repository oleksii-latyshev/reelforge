import json

from reelforge.modules.jobs import SqliteJobStore, steps_of
from reelforge.modules.workflows import order, template
from tests.modules.jobs.builders import STEPS, TOPIC


def test_node_runs_are_stored_in_the_scheduler_order(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)

    nodes = [(node.id, node.type) for node in store.node_runs(job_id)]

    assert nodes == [(node.id, node.type) for node in order(template())]
    assert tuple(step.id for step in steps_of(store.node_runs(job_id))) == STEPS


def test_a_new_job_is_queued_with_every_step_pending(store: SqliteJobStore) -> None:
    stored = store.find(store.create(TOPIC, "{}", None))

    assert stored is not None
    assert (stored.record.topic, stored.record.status) == (TOPIC, "queued")
    assert [(step.id, step.status) for step in steps_of(stored.nodes)] == [
        (name, "pending") for name in STEPS
    ]


def test_equal_workflows_share_one_stored_definition(store: SqliteJobStore) -> None:
    first = store.find(store.create(TOPIC, "{}", template()))
    second = store.find(store.create("Why the sky is blue", "{}", None))

    assert first is not None and second is not None
    assert first.definition == second.definition
    assert json.loads(first.definition or "")["name"] == template().name


def test_an_unknown_job_is_not_found(store: SqliteJobStore) -> None:
    assert store.find("nope") is None
    assert store.node_runs("nope") == []


def test_the_newest_jobs_are_listed_first(store: SqliteJobStore) -> None:
    ids = [store.create(f"Topic {n}", "{}", None) for n in range(3)]

    assert [stored.record.id for stored in store.list_recent(2)] == [ids[2], ids[1]]


def test_the_oldest_queued_job_is_claimed_after_the_one_a_worker_left_running(
    store: SqliteJobStore,
) -> None:
    first = store.create("First", "{}", None)
    second = store.create("Second", "{}", None)

    claimed = store.claim()
    assert claimed is not None and claimed.id == first
    assert claimed.definition is not None
    again = store.claim()
    assert again is not None and again.id == first
    store.finish(first, "done")
    last = store.claim()
    assert last is not None and last.id == second
    store.finish(second, "failed")
    assert store.claim() is None


def test_a_node_run_changes_only_the_fields_it_is_given(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)

    store.update_node(job_id, "script", status="done", seconds=1.5, peak_memory_mb=300)
    store.set_scenes_total(job_id, STEPS[1:6], 6)

    nodes = {node.id: node for node in store.node_runs(job_id)}
    assert (nodes["script"].status, nodes["script"].seconds, nodes["script"].peak_memory_mb) == (
        "done",
        1.5,
        300,
    )
    assert (nodes["keyframes"].status, nodes["keyframes"].scenes_total) == ("pending", 6)
    assert nodes["assemble"].scenes_total is None


def test_a_retry_resets_only_the_failed_node_of_a_failed_job(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)
    assert not store.retry(job_id)
    store.update_node(job_id, "script", status="done")
    store.update_node(job_id, "keyframes", status="failed", error="Broken.", seconds=3.0)
    store.finish(job_id, "failed")

    assert store.retry(job_id)

    nodes = {node.id: node for node in store.node_runs(job_id)}
    assert (nodes["script"].status, nodes["keyframes"].status) == ("done", "pending")
    assert (nodes["keyframes"].error, nodes["keyframes"].seconds) == (None, None)
    stored = store.find(job_id)
    assert stored is not None and stored.record.status == "queued"


def test_a_review_is_waiting_until_it_is_approved(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)
    assert not store.approve_review(job_id)

    store.wait_for_review(job_id, "script")
    waiting = store.find(job_id)
    assert waiting is not None and waiting.record.status == "waiting"

    assert store.approve_review(job_id)
    approved = store.find(job_id)
    assert approved is not None
    assert (approved.record.status, approved.nodes[1].status) == ("queued", "pending")


def test_a_finished_job_is_queued_again_with_the_given_nodes_reset(
    store: SqliteJobStore,
) -> None:
    job_id = store.create(TOPIC, "{}", None)
    assert not store.requeue(job_id, STEPS[1:])
    for name in STEPS:
        store.update_node(job_id, name, status="done", seconds=2.0)
    store.finish(job_id, "done")

    assert store.requeue(job_id, STEPS[1:])

    statuses = {node.id: node.status for node in store.node_runs(job_id)}
    assert statuses["script"] == "done"
    assert {statuses[name] for name in STEPS[1:]} == {"pending"}


def test_adding_nodes_keeps_the_ones_a_job_has(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)
    store.update_node(job_id, "script", status="done")

    store.add_nodes(job_id, template())

    nodes = {node.id: node for node in store.node_runs(job_id)}
    assert (nodes["script"].status, len(nodes)) == ("done", len(order(template())))


def test_a_job_queued_again_has_no_failed_node_left(store: SqliteJobStore) -> None:
    job_id = store.create(TOPIC, "{}", None)
    store.update_node(job_id, "depth", status="failed", error="Broken.")
    store.finish(job_id, "failed")

    assert store.requeue(job_id, ["voice"])

    assert {node.status for node in store.node_runs(job_id)} == {"pending"}


def test_a_batch_is_claimed_in_the_order_it_was_given(store: SqliteJobStore) -> None:
    ids = store.create_batch([f"Topic {n}" for n in range(5)], "{}", None)

    claimed = []
    while (job := store.claim()) is not None:
        claimed.append((job.id, job.topic))
        store.finish(job.id, "done")

    assert claimed == [(job_id, f"Topic {n}") for n, job_id in enumerate(ids)]
