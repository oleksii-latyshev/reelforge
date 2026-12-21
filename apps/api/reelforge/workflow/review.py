"""The review step: the user approves the script before the run goes on (docs/architecture/
pipeline.md › Review).

An approval is `<review>/approval.json`, the SHA-256 of the `script.json` it approved. It survives a
restart, and a script that changes afterwards needs a new one. The step loads no model: approved, it
copies the script on; not approved, the engine stops the job as `waiting` before it runs.
"""

import hashlib
import json
from pathlib import Path

from reelforge.pipeline.files import write_atomic
from reelforge.pipeline.script import script_path

APPROVAL_FILE = "approval.json"


class AwaitingReview(Exception):
    """The run reached a review whose script is not approved; the job waits for the user."""

    def __init__(self, node_id: str) -> None:
        super().__init__(f"Step '{node_id}' waits for the user to approve the script.")
        self.node_id = node_id


def script_hash(script_folder: Path) -> str:
    return hashlib.sha256(script_path(script_folder).read_bytes()).hexdigest()


def approved(script_folder: Path, folder: Path) -> bool:
    """Whether the script in `script_folder` is the one approved in the review's `folder`."""
    path = folder / APPROVAL_FILE
    if not path.exists() or not script_path(script_folder).exists():
        return False
    return bool(
        json.loads(path.read_text(encoding="utf-8"))["script"] == script_hash(script_folder)
    )


def approve(script_folder: Path, folder: Path) -> None:
    """Approve the script in `script_folder` as it is now."""
    record = {"script": script_hash(script_folder)}
    write_atomic(folder / APPROVAL_FILE, json.dumps(record, indent=2) + "\n")


def run(script_folder: Path, folder: Path) -> Path:
    """Pass the approved script on; the engine checks the approval before it runs the step."""
    if not approved(script_folder, folder):
        raise AwaitingReview(folder.name)
    return write_atomic(script_path(folder), script_path(script_folder).read_bytes())
