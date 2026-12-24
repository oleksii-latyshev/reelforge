import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

from reelforge.core import this_mac
from reelforge.modules.steps.domain.models import StepMetrics
from reelforge.modules.steps.infra.files import write_atomic


def read_metrics(job_dir: Path) -> dict[str, Any]:
    path = job_dir / "metrics.json"
    if not path.exists():
        return {"peak_limit_bytes": this_mac().peak_limit, "steps": {}}
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


def annotate(job_dir: Path, name: str, **fields: object) -> None:
    data = read_metrics(job_dir)
    entry = {**data["steps"].get(name, {}), **fields}
    data["steps"][name] = {key: value for key, value in entry.items() if value is not None}
    write_atomic(job_dir / "metrics.json", json.dumps(data, indent=2) + "\n")


def record(job_dir: Path, name: str, metrics: StepMetrics) -> None:
    annotate(job_dir, name, **asdict(metrics))
