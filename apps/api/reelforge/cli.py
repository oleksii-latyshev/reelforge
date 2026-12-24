import argparse
import sys
from datetime import datetime
from pathlib import Path

from reelforge.core import Settings, use_mac
from reelforge.modules.workflows import (
    STEP_ERRORS,
    WORKFLOW_FILE,
    default_providers,
    job_workflow,
    parse,
    regenerate_scene,
    run_workflow,
    template,
    use_keys,
    with_params,
)
from reelforge.modules.workflows import topic as job_topic


def main(argv: list[str] | None = None) -> int:
    settings = Settings.from_environment()
    use_keys(settings.keys)
    use_mac(settings.mac)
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
    sys.stdout.write(f"Job folder: {job_dir}\n")
    try:
        if args.command == "regenerate":
            deleted = regenerate_scene(job_dir, args.scene, args.prompt)
            sys.stdout.write(f"Scene {args.scene}: deleted {len(deleted)} files\n")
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
        if args.video:
            workflow = with_params(workflow, "motion", video=True)
        final = run_workflow(workflow, job_dir, default_providers(settings))
    except STEP_ERRORS as error:
        sys.stderr.write(f"Failed: {error}\n")
        return 1
    sys.stdout.write(f"Video: {final}\n" if final else "Done; this workflow makes no video.\n")
    return 0
