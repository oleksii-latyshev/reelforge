import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, Literal, cast

from reelforge.modules.steps.domain.models import Model, Step, StepMetrics
from reelforge.modules.steps.infra.memory import peak, reset_peak
from reelforge.modules.steps.infra.metrics import record


class Loaded:
    def __init__(self) -> None:
        self.key: str | None = None
        self.model: Model | None = None

    def get[M: Model](self, key: str, load: Callable[[], M]) -> M:
        if self.key != key or self.model is None:
            self.release()
            self.model, self.key = load(), key
        return cast(M, self.model)

    def release(self) -> None:
        model, self.model, self.key = self.model, None, None
        if model is not None:
            model.unload()


def run_step(step: Step[Any], job_dir: Path, loaded: Loaded | None = None) -> StepMetrics:
    key = step.model_key
    shared = loaded if loaded is not None and key is not None else None
    if loaded is not None and (key is None or loaded.key != key):
        loaded.release()
    reset_peak()
    started = time.monotonic()
    model = shared.get(key, step.model) if shared is not None and key is not None else step.model()
    status: Literal["done", "failed"] = "failed"
    try:
        step.run(job_dir, model)
        status = "done"
    finally:
        try:
            metrics = StepMetrics(status, round(time.monotonic() - started, 1), peak())
            record(job_dir, step.name, metrics)
        finally:
            if shared is None:
                model.unload()
            elif status == "failed":
                shared.release()
    return metrics
