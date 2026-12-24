import shutil
from collections.abc import Iterable
from pathlib import Path

from reelforge.modules.steps import begin_new_take, read_script, script_path, write_script
from reelforge.modules.workflows.domain.graph import reaches, script_critics
from reelforge.modules.workflows.domain.node_types import NODE_TYPES
from reelforge.modules.workflows.domain.workflow import Workflow
from reelforge.modules.workflows.errors import (
    JobMetricsUnreadableError,
    JobScriptMissingError,
    SceneMissingError,
)
from reelforge.modules.workflows.infra import approvals
from reelforge.modules.workflows.service.context import Job
from reelforge.modules.workflows.service.layout import first_folder, job_workflow


def topic(job_dir: Path) -> str:
    workflow = job_workflow(job_dir)
    for node in workflow.of_type("topic"):
        if node.params["text"].strip():
            return str(node.params["text"])
    folder = first_folder(workflow, "script", job_dir)
    if folder is None or not script_path(folder).exists():
        raise JobScriptMissingError(job_dir, "; pass the topic to start the job.")
    return read_script(folder).topic


def regenerate_scene(job_dir: Path, number: int, image_prompt: str | None = None) -> list[Path]:
    workflow = job_workflow(job_dir)
    scripts = workflow.of_type("script")
    folder = job_dir / scripts[0].id if scripts else None
    if folder is None or not script_path(folder).exists():
        raise JobScriptMissingError(job_dir, ", so it has no scenes yet.")
    script = read_script(folder)
    count = len(script.scenes)
    if not 1 <= number <= count:
        raise SceneMissingError(number, count)
    scene = script.scenes[number - 1]
    new_prompt = image_prompt.strip() if image_prompt is not None else ""
    if new_prompt and new_prompt != scene.image_prompt:
        scene.image_prompt = new_prompt
    else:
        scene.seed += 1
    write_script(script, folder)
    for node_id, script_folder in reviewed(workflow, job_dir):
        if (job_dir / node_id / approvals.APPROVAL_FILE).exists():
            approvals.approve(script_folder, job_dir / node_id)
    deleted = []
    critics = script_critics(workflow)
    for node in workflow.nodes:
        if node.id == scripts[0].id or node.id in critics:
            continue
        if not reaches(workflow, scripts[0].id, node.id):
            continue
        kind = NODE_TYPES[node.type]
        names = [f"scene-{number:02d}{kind.suffix}"] if kind.suffix else kind.outputs_for(count)
        for name in names:
            path = job_dir / node.id / name
            if path.exists():
                path.unlink()
                deleted.append(path)
    return deleted


def start_over(job_dir: Path, node_ids: Iterable[str]) -> None:
    for node_id in node_ids:
        try:
            begin_new_take(job_dir, node_id)
        except ValueError as error:
            raise JobMetricsUnreadableError from error
        if (job_dir / node_id).exists():
            shutil.rmtree(job_dir / node_id)


def reviewed(workflow: Workflow, job_dir: Path) -> list[tuple[str, Path]]:
    found = []
    for node in workflow.of_type("review"):
        folder = Job(workflow, job_dir).inputs(node)["script"]
        if script_path(folder).exists():
            found.append((node.id, folder))
    return found


def approve(job_dir: Path) -> list[str]:
    workflow = job_workflow(job_dir)
    done = []
    for node_id, folder in reviewed(workflow, job_dir):
        if not approvals.approved(folder, job_dir / node_id):
            approvals.approve(folder, job_dir / node_id)
            done.append(node_id)
    return done
