import pytest

from reelforge.modules.jobs.domain import (
    JobStatus,
    NodeRun,
    can_approve,
    can_regenerate,
    is_settled,
    nodes_after_script,
    state_of,
    steps_of,
)
from reelforge.modules.workflows import loops, template


def a_node(node_id: str, node_type: str) -> NodeRun:
    return NodeRun(node_id, node_type, "pending", 0, None, None, None, None, None)


def test_the_topic_input_is_not_a_step() -> None:
    nodes = [a_node("topic", "topic"), a_node("script", "script")]

    assert [step.id for step in steps_of(nodes)] == ["script"]


@pytest.mark.parametrize(
    ("status", "approvable", "regenerable", "settled"),
    [
        ("queued", False, False, False),
        ("running", False, False, False),
        ("waiting", True, False, True),
        ("done", False, True, True),
        ("failed", False, True, True),
    ],
)
def test_the_status_decides_what_a_job_can_do(
    status: JobStatus, approvable: bool, regenerable: bool, settled: bool
) -> None:
    assert (can_approve(status), can_regenerate(status), is_settled(status)) == (
        approvable,
        regenerable,
        settled,
    )


def test_a_video_belongs_to_a_done_job_only() -> None:
    assert state_of("done", "assemble/final.mp4").video == "assemble/final.mp4"
    assert state_of("failed", "assemble/final.mp4").video is None


def test_a_regenerate_reruns_the_nodes_after_the_script() -> None:
    workflow = template()

    assert nodes_after_script(workflow) == [
        "keyframes",
        "depth",
        "voice",
        "subtitles",
        "motion",
        "assemble",
    ]
    assert not loops(workflow)
