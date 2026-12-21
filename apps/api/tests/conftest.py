import json
import socket
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from reelforge.modules.steps import Script
from reelforge.modules.steps.domain.script import Scene

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def job_dir(tmp_path: Path) -> Path:
    """A job whose `script/script.json` has 6 scenes; scene n narrates 10 + n words."""
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light",
        scenes=[
            Scene(narration=" ".join(["word"] * (10 + n)), image_prompt="a reef")
            for n in range(1, 7)
        ],
    )
    path = tmp_path / "script" / "script.json"
    path.parent.mkdir(parents=True)
    path.write_text(script.model_dump_json())
    return tmp_path


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tests never reach the internet; cloud adapters replay recorded responses (AGENTS.md)."""

    def refuse(*args: object, **kwargs: object) -> None:
        raise RuntimeError("Tests must not open network connections.")

    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)
    for name in ("ELEVENLABS_API_KEY", "FAL_KEY", "REPLICATE_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def recorded() -> Callable[[str, str], Any]:
    """Load `fixtures/<provider>/<name>.json`, a response built from the API reference."""

    def load(provider: str, name: str) -> Any:
        return json.loads((FIXTURES / provider / f"{name}.json").read_text("utf-8"))

    return load
