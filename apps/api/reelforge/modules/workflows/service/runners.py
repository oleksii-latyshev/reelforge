from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from reelforge.modules.providers import (
    DepthProvider,
    ImageProvider,
    LLMProvider,
    MotionProvider,
    TranscribeProvider,
    VisionProvider,
    VoiceProvider,
)
from reelforge.modules.steps import (
    AgentRequest,
    AssembleRequest,
    DepthRequest,
    FrameCriticRequest,
    KeyframesRequest,
    MotionRequest,
    NoModel,
    ScriptRequest,
    Step,
    SubtitlesRequest,
    run_agent,
    run_assemble,
    run_depth,
    run_frame_critic,
    run_keyframes,
    run_motion,
    run_script,
    run_subtitles,
    run_voice,
    summary,
    take_of,
    write_answer,
    write_atomic,
)
from reelforge.modules.workflows.domain.graph import Node
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.providers import PROVIDERS
from reelforge.modules.workflows.service.context import Attempt, Job
from reelforge.modules.workflows.service.review import run_review


@dataclass(frozen=True)
class NodeContext:
    folder: Path
    inputs: Mapping[str, Path]
    params: Any
    providers: Mapping[str, Callable[[], Any]]
    attempt: Attempt
    take: int


def topic_node(context: NodeContext, _model: object) -> object:
    return write_atomic(context.folder / "topic.txt", context.params.text)


def script_node(context: NodeContext, llm: LLMProvider) -> object:
    topic = (context.inputs["topic"] / "topic.txt").read_text(encoding="utf-8")
    params = context.params
    request = ScriptRequest(
        topic, context.folder, llm, params.instructions, context.attempt.feedback
    )
    return run_script(request)


def agent_node(context: NodeContext, llm: LLMProvider) -> object:
    params = context.params
    request = AgentRequest(
        context.inputs["script"],
        context.folder,
        llm,
        params.role,
        params.pass_score,
        params.instructions,
    )
    return run_agent(request)


def review_node(context: NodeContext, _model: object) -> object:
    return run_review(context.inputs["script"], context.folder)


def keyframes_node(context: NodeContext, images: ImageProvider) -> object:
    params = context.params
    request = KeyframesRequest(
        context.inputs["script"],
        context.folder,
        images,
        context.attempt.on_scene,
        params.style,
        PROVIDERS[params.provider].draws_from_reference,
        context.attempt.seeds,
        context.take,
    )
    return run_keyframes(request)


def frame_critic_node(context: NodeContext, vision: VisionProvider) -> object:
    script, images = context.inputs["script"], context.inputs["images"]
    judging = context.attempt.judging
    if judging is not None:
        return run_frame_critic(
            FrameCriticRequest(script, images, vision, judging.turns, judging.on_verdict)
        )
    verdicts = run_frame_critic(FrameCriticRequest(script, images, vision))
    return write_answer(summary(verdicts), context.folder)


def depth_node(context: NodeContext, depth: DepthProvider) -> object:
    request = DepthRequest(
        context.inputs["script"],
        context.inputs["images"],
        context.folder,
        depth,
        context.attempt.on_scene,
    )
    return run_depth(request)


def voice_node(context: NodeContext, voice: VoiceProvider) -> object:
    return run_voice(context.inputs["script"], context.folder, voice, context.attempt.on_scene)


def subtitles_node(context: NodeContext, transcriber: TranscribeProvider) -> object:
    request = SubtitlesRequest(
        context.inputs["script"],
        context.inputs["audio"],
        context.folder,
        transcriber,
        context.attempt.on_scene,
    )
    return run_subtitles(request)


def motion_node(context: NodeContext, video: MotionProvider) -> object:
    params = context.params
    request = MotionRequest(
        script=context.inputs["script"],
        keyframes=context.inputs["images"],
        depth=context.inputs["depth"],
        voice=context.inputs["audio"],
        folder=context.folder,
        motion=context.providers[params.provider](),
        video=video if params.video else None,
        on_scene=context.attempt.on_scene,
    )
    return run_motion(request)


def assemble_node(context: NodeContext, _model: object) -> object:
    request = AssembleRequest(
        context.inputs["script"],
        context.inputs["clips"],
        context.inputs["audio"],
        context.inputs["words"],
        context.folder,
    )
    return run_assemble(request)


RUNNERS: dict[str, Callable[[NodeContext, Any], object]] = {
    "topic": topic_node,
    "script": script_node,
    "agent": agent_node,
    "review": review_node,
    "keyframes": keyframes_node,
    "frame-critic": frame_critic_node,
    "depth": depth_node,
    "voice": voice_node,
    "subtitles": subtitles_node,
    "motion": motion_node,
    "assemble": assemble_node,
}


def node_step(
    job: Job, node: Node, factories: Mapping[str, Callable[[], Any]], attempt: Attempt | None = None
) -> Step[Any]:
    attempt = attempt or Attempt()
    kind = NODE_TYPES[node.type]
    params = kind.params.model_validate(node.params)
    model = kind.model(params)
    context = NodeContext(
        job.folder / node.id,
        job.inputs(node),
        params,
        factories,
        attempt,
        take_of(job.folder, node.id),
    )
    run = RUNNERS[node.type]
    return Step(
        node.id,
        factories[model] if model is not None else NoModel,
        lambda _folder, loaded: run(context, loaded),
        model,
    )
