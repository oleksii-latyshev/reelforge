from pathlib import Path

from reelforge.modules.steps.domain.critique import ANSWER_FILE, Critique
from reelforge.modules.steps.domain.frames import FrameCritique
from reelforge.modules.steps.domain.script import Script, script_path
from reelforge.modules.steps.domain.subtitles import Subtitles
from reelforge.modules.steps.infra.files import write_atomic


def write_script(script: Script, folder: Path) -> Path:
    return write_atomic(script_path(folder), script.model_dump_json(indent=2) + "\n")


def read_script(folder: Path) -> Script:
    return Script.model_validate_json(script_path(folder).read_text(encoding="utf-8"))


def read_answer(folder: Path) -> Critique:
    return Critique.model_validate_json((folder / ANSWER_FILE).read_text(encoding="utf-8"))


def write_answer(answer: Critique | FrameCritique, folder: Path) -> Path:
    return write_atomic(folder / ANSWER_FILE, answer.model_dump_json(indent=2) + "\n")


def write_subtitles(subtitles: Subtitles, path: Path) -> Path:
    return write_atomic(path, subtitles.model_dump_json(indent=2) + "\n")


def read_subtitles(path: Path) -> Subtitles:
    return Subtitles.model_validate_json(path.read_text("utf-8"))
