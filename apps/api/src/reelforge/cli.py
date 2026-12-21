"""`reelforge run "<topic>"`: run a workflow (the `explainer-reel` template unless `--workflow`).

`reelforge run --job-dir <dir>` resumes a job with the workflow it ran: finished nodes are skipped
without loading their model. `reelforge regenerate <dir> --scene N` redoes one scene and the final
video.

The engine (`reelforge.workflow.engine`) runs one node at a time; the model manager
(`pipeline/manager.py`) keeps only one model in memory. Providers are imported only when their node
runs, so this module imports on any platform.
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict

from reelforge.pipeline.agent import AgentError
from reelforge.pipeline.assemble import AssembleError
from reelforge.pipeline.job import JobError, regenerate_scene
from reelforge.pipeline.job import topic as job_topic
from reelforge.pipeline.script import ScriptError
from reelforge.pipeline.subtitles import SubtitlesError
from reelforge.providers.cloud.jobs import CloudError
from reelforge.providers.image import ImageError
from reelforge.providers.llm import LLMError
from reelforge.providers.motion import MotionError
from reelforge.workflow.engine import WORKFLOW_FILE, job_workflow, run_workflow
from reelforge.workflow.model import Workflow, WorkflowError, parse, template, with_params

# Errors whose message says what to do; anything else is a bug and shows its traceback.
STEP_ERRORS = (
    AgentError, AssembleError, CloudError, ImageError, JobError, LLMError, MotionError,
    ScriptError, SubtitlesError, WorkflowError,
)  # fmt: skip


class JobProviders(BaseModel):
    """The provider choice `POST /api/jobs` still takes: the voice, set on every voice node."""

    model_config = ConfigDict(extra="forbid")

    voice: Literal["kokoro", "elevenlabs"] = "kokoro"


def job_workflow_for(
    topic: str, workflow: Workflow | None = None, providers: JobProviders | None = None
) -> Workflow:
    """The workflow a job runs: the template unless given, with its topic and voice set."""
    chosen = workflow or template()
    if providers is not None and "voice" in providers.model_fields_set:
        chosen = with_params(chosen, "voice", provider=providers.voice)
    return with_params(chosen, "topic", text=topic)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="reelforge", description="Turn a topic into a video.")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="run every unfinished node of a workflow")
    run.add_argument(
        "topic",
        nargs="?",
        help='what the video explains, such as "Why octopuses have three hearts"; '
        "leave it out to resume the job in --job-dir",
    )
    run.add_argument(
        "--job-dir",
        type=Path,
        help="folder for the job's files (default: jobs/<date-time>); an existing job resumes",
    )
    run.add_argument(
        "--workflow",
        type=Path,
        help="a workflow.json to run (default: the job's own workflow, else explainer-reel)",
    )
    regenerate = commands.add_parser(
        "regenerate", help="redo one scene of a job from its keyframe on, then the final video"
    )
    regenerate.add_argument("job_dir", type=Path, help="the job's folder")
    regenerate.add_argument("--scene", type=int, required=True, help="scene number, from 1")
    regenerate.add_argument(
        "--prompt",
        help="a new image prompt for the scene (default: keep it and draw a new variant)",
    )
    for command in (run, regenerate):
        command.add_argument(
            "--video",
            action="store_true",
            help="render `motion: video` scenes with LTX-Video in ComfyUI (experimental, slow)",
        )
    args = parser.parse_args(argv)

    if args.command == "run" and args.topic is None and args.job_dir is None:
        parser.error("run needs a topic, or --job-dir to resume a job")
    job_dir: Path = args.job_dir or Path("jobs") / datetime.now().strftime("%Y%m%d-%H%M%S")
    print(f"Job folder: {job_dir}")
    try:
        if args.command == "regenerate":
            deleted = regenerate_scene(job_dir, args.scene, args.prompt)
            print(f"Scene {args.scene}: deleted {len(deleted)} files")
        given = getattr(args, "workflow", None)
        if given is not None:
            workflow = parse(given.read_text(encoding="utf-8"))
        elif (job_dir / WORKFLOW_FILE).exists():
            workflow = job_workflow(job_dir)
        else:
            workflow = template()
        topic = args.topic if args.command == "run" else None
        has_topic = any(node.params["text"].strip() for node in workflow.of_type("topic"))
        if topic is None and not has_topic:
            topic = job_topic(job_dir)
        if topic is not None:
            workflow = with_params(workflow, "topic", text=topic)
        # Without --video a job keeps the setting it ran with (its workflow.json).
        if args.video:
            workflow = with_params(workflow, "motion", video=True)
        final = run_workflow(workflow, job_dir)
    except STEP_ERRORS as error:
        print(f"Failed: {error}", file=sys.stderr)
        return 1
    print(f"Video: {final}" if final else "Done; this workflow makes no video.")
    return 0
