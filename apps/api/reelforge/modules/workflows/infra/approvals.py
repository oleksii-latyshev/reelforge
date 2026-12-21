import hashlib
import json
from pathlib import Path

from reelforge.modules.steps import script_path, write_atomic

APPROVAL_FILE = "approval.json"


def script_hash(script_folder: Path) -> str:
    return hashlib.sha256(script_path(script_folder).read_bytes()).hexdigest()


def approved(script_folder: Path, folder: Path) -> bool:
    path = folder / APPROVAL_FILE
    if not path.exists() or not script_path(script_folder).exists():
        return False
    return bool(
        json.loads(path.read_text(encoding="utf-8"))["script"] == script_hash(script_folder)
    )


def approve(script_folder: Path, folder: Path) -> None:
    record = {"script": script_hash(script_folder)}
    write_atomic(folder / APPROVAL_FILE, json.dumps(record, indent=2) + "\n")
