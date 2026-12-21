from collections.abc import Callable
from dataclasses import replace
from typing import Any

import pytest

from reelforge.modules.workflows import (
    NODE_TYPES,
    Workflow,
    WorkflowError,
    order,
    template,
    with_params,
)
from tests.modules.workflows.fakes import TOPIC


def test_the_template_is_the_seven_steps_after_the_topic() -> None:
    assert [node.id for node in order(template())] == [
        "topic",
        "script",
        "keyframes",
        "depth",
        "voice",
        "subtitles",
        "motion",
        "assemble",
    ]


def graph(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> dict[str, Any]:
    return {"name": "Test", "nodes": nodes, "edges": edges}


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (
            graph([{"id": "a", "type": "nope"}], []),
            "Node 'a' has the unknown type 'nope'",
        ),
        (
            graph([{"id": "a", "type": "topic"}, {"id": "a", "type": "topic"}], []),
            "Two nodes have the id 'a'",
        ),
        (
            graph(
                [
                    {"id": "t", "type": "topic"},
                    {"id": "u", "type": "topic"},
                    {"id": "s", "type": "script"},
                ],
                [{"from": "t.topic", "to": "s.topic"}, {"from": "u.topic", "to": "s.topic"}],
            ),
            "Input s.topic has two edges into it",
        ),
        (
            graph([{"id": "s", "type": "script"}], []),
            "Input s.topic (Topic) is not connected",
        ),
        (
            graph(
                [{"id": "t", "type": "topic"}, {"id": "s", "type": "script"}],
                [{"from": "t.topic", "to": "s.script"}],
            ),
            "node 's' (script) has no input 'script'; its inputs: topic.",
        ),
        (
            graph(
                [
                    {"id": "s", "type": "script"},
                    {"id": "d", "type": "depth"},
                    {"id": "k", "type": "keyframes"},
                ],
                [
                    {"from": "s.script", "to": "k.script"},
                    {"from": "k.images", "to": "d.images"},
                    {"from": "s.script", "to": "d.script"},
                    {"from": "s.script", "to": "s.topic"},
                ],
            ),
            "joins Script to Topic",
        ),
    ],
)
def test_an_invalid_graph_says_what_is_wrong(data: dict[str, Any], message: str) -> None:
    with pytest.raises(ValueError, match=message.replace("(", r"\(").replace(")", r"\)")):
        Workflow.model_validate(data)


@pytest.fixture
def revise(monkeypatch: pytest.MonkeyPatch) -> None:
    kind = replace(NODE_TYPES["script"], inputs={"draft": "Script"})
    monkeypatch.setitem(NODE_TYPES, "revise", kind)


def revising(*edges: dict[str, Any]) -> dict[str, Any]:
    return graph(
        [
            {"id": "t", "type": "topic", "params": {"text": TOPIC}},
            {"id": "s", "type": "script"},
            {"id": "a", "type": "revise"},
            {"id": "b", "type": "revise"},
        ],
        [{"from": "t.topic", "to": "s.topic"}, *edges],
    )


@pytest.mark.usefixtures("revise")
def test_a_loop_without_a_round_limit_is_refused() -> None:
    with pytest.raises(ValueError, match="loop among the nodes a, b; give the edge back"):
        Workflow.model_validate(
            revising({"from": "a.script", "to": "b.draft"}, {"from": "b.script", "to": "a.draft"})
        )


def test_a_cloud_provider_needs_its_key(provider_keys: Callable[..., None]) -> None:
    with pytest.raises(WorkflowError, match="needs ELEVENLABS_API_KEY, which is not set"):
        with_params(template(), "voice", provider="elevenlabs")

    provider_keys("ELEVENLABS_API_KEY")
    voice = with_params(template(), "voice", provider="elevenlabs").node("voice")
    assert voice.params == {"provider": "elevenlabs"}


def test_a_text_that_is_too_long_is_refused() -> None:
    with pytest.raises(WorkflowError, match="style: String should have at most 200 characters"):
        with_params(template(), "keyframes", style="x" * 201)
