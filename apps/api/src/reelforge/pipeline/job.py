"""Resume and regeneration (docs/architecture/pipeline.md, Resume).

The engine's cache does the work (`reelforge.workflow.engine`): a finished node is skipped, and a
node that runs again redoes only the scenes whose inputs changed. Regenerating a scene therefore
only edits the scene in `script.json`; deleting its outputs shows the change at once.
"""

from pathlib import Path

from reelforge.pipeline.script import read_script, script_path, write_script
from reelforge.workflow import review
from reelforge.workflow.engine import first_folder, input_folders, job_workflow
from reelforge.workflow.model import Workflow, loops, reaches
from reelforge.workflow.nodes import NODE_TYPES


class JobError(Exception):
    """The job folder cannot be resumed or regenerated; the message says why."""


def topic(job_dir: Path) -> str:
    """The topic of a job that has started, to resume it without asking again."""
    workflow = job_workflow(job_dir)
    for node in workflow.of_type("topic"):
        if node.params["text"].strip():
            return str(node.params["text"])
    folder = first_folder(workflow, "script", job_dir)
    if folder is None or not script_path(folder).exists():
        raise JobError(f"{job_dir} has no script/script.json; pass the topic to start the job.")
    return read_script(folder).topic


def regenerate_scene(job_dir: Path, number: int, image_prompt: str | None = None) -> list[Path]:
    """Prepare scene `number` to be drawn again and delete its outputs and the final video.

    With a new `image_prompt` the script keeps the scene's seed; without one, or with the same
    prompt, the seed goes up by 1 so the next draw is a new variant. Every node downstream of the
    script loses this scene's file (per-scene nodes) or its output (the final video); the next run
    redoes only this scene and the final video. Returns the deleted files.
    """
    workflow = job_workflow(job_dir)
    scripts = workflow.of_type("script")
    folder = job_dir / scripts[0].id if scripts else None
    if folder is None or not script_path(folder).exists():
        raise JobError(f"{job_dir} has no script/script.json, so it has no scenes yet.")
    script = read_script(folder)
    count = len(script.scenes)
    if not 1 <= number <= count:
        raise JobError(f"Scene {number} does not exist; the script has scenes 1 to {count}.")
    scene = script.scenes[number - 1]
    new_prompt = image_prompt.strip() if image_prompt is not None else ""
    if new_prompt and new_prompt != scene.image_prompt:
        scene.image_prompt = new_prompt
    else:
        scene.seed += 1
    write_script(script, folder)
    # The user edited the script after approving it: the edit needs no second approval.
    for node_id, script_folder in reviewed(workflow, job_dir):
        if (job_dir / node_id / review.APPROVAL_FILE).exists():
            review.approve(script_folder, job_dir / node_id)
    deleted = []
    # A critic in a loop judged the script before this edit; asking it again would rewrite the
    # script the user just changed.
    critics = {loop.critic for loop in loops(workflow)}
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


def reviewed(workflow: Workflow, job_dir: Path) -> list[tuple[str, Path]]:
    """Every review step whose script is written, with the folder of that script."""
    found = []
    for node in workflow.of_type("review"):
        folder = input_folders(workflow, node, job_dir)["script"]
        if script_path(folder).exists():
            found.append((node.id, folder))
    return found


def approve(job_dir: Path) -> list[str]:
    """Approve the script of every review that has one, as it is now; return their ids."""
    workflow = job_workflow(job_dir)
    approved = []
    for node_id, folder in reviewed(workflow, job_dir):
        if not review.approved(folder, job_dir / node_id):
            review.approve(folder, job_dir / node_id)
            approved.append(node_id)
    return approved
