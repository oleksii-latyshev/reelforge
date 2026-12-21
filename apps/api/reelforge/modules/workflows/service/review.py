from pathlib import Path

from reelforge.modules.steps import script_path, write_atomic
from reelforge.modules.workflows.errors import AwaitingReviewError
from reelforge.modules.workflows.infra.approvals import approved


def run_review(script_folder: Path, folder: Path) -> Path:
    if not approved(script_folder, folder):
        raise AwaitingReviewError(folder.name)
    return write_atomic(script_path(folder), script_path(script_folder).read_bytes())
