import json
import socket
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

from reelforge.core import Settings, use_mac
from reelforge.modules.steps import Script
from reelforge.modules.steps.domain.script import Scene
from reelforge.modules.workflows import use_keys

FIXTURES = Path(__file__).parent / "fixtures"


def use_keys_of(*names: str) -> None:
    use_keys(names)


@pytest.fixture
def job_dir(tmp_path: Path) -> Path:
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
    def refuse(*args: object, **kwargs: object) -> None:
        raise RuntimeError("Tests must not open network connections.")

    monkeypatch.setattr(socket, "create_connection", refuse)
    monkeypatch.setattr(socket.socket, "connect", refuse)


@pytest.fixture(autouse=True)
def provider_keys() -> Iterator[Callable[..., None]]:
    use_keys([])
    yield use_keys_of
    use_keys([])


@pytest.fixture(autouse=True)
def on_an_unknown_mac() -> Iterator[None]:
    use_mac(Settings().mac)
    yield
    use_mac(Settings().mac)


@pytest.fixture
def recorded() -> Callable[[str, str], Any]:
    def load(provider: str, name: str) -> Any:
        return json.loads((FIXTURES / provider / f"{name}.json").read_text("utf-8"))

    return load
