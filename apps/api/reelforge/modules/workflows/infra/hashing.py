import hashlib
import json
from pathlib import Path
from typing import Any

from reelforge.modules.workflows.domain.graph import Node

CHUNK = 1 << 20


def digest(value: object) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def set_params(node: Node) -> dict[str, Any]:
    return {name: value for name, value in node.params.items() if value != ""}


class Hasher:
    def __init__(self) -> None:
        self.files: dict[tuple[Path, int, int], str] = {}

    def file(self, path: Path) -> str:
        stat = path.stat()
        stamp = (path, stat.st_size, stat.st_mtime_ns)
        if stamp not in self.files:
            sha = hashlib.sha256()
            with path.open("rb") as data:
                for chunk in iter(lambda: data.read(CHUNK), b""):
                    sha.update(chunk)
            self.files[stamp] = sha.hexdigest()
        return self.files[stamp]

    def folder(self, folder: Path, pattern: str = "*") -> str:
        files = sorted(
            path for path in folder.glob(pattern) if path.is_file() and ".tmp" not in path.suffixes
        )
        return digest({path.name: self.file(path) for path in files})
