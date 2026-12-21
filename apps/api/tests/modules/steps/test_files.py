from pathlib import Path

import pytest

from reelforge.modules.steps.infra.files import atomic_path, write_atomic


def test_the_file_appears_only_when_complete(tmp_path: Path) -> None:
    path = tmp_path / "voice" / "scene-01.wav"
    with atomic_path(path) as temporary:
        assert temporary == tmp_path / "voice" / "scene-01.tmp.wav"
        temporary.write_bytes(b"half")
        assert not path.exists()

    assert path.read_bytes() == b"half"
    assert not temporary.exists()


def test_a_failed_write_leaves_neither_file(tmp_path: Path) -> None:
    path = tmp_path / "scene-01.png"
    with pytest.raises(RuntimeError), atomic_path(path) as temporary:
        temporary.write_bytes(b"half")
        raise RuntimeError

    assert list(tmp_path.iterdir()) == []


def test_write_atomic_replaces_an_existing_file(tmp_path: Path) -> None:
    path = write_atomic(tmp_path / "script.json", "old")
    write_atomic(path, "new")

    assert path.read_text() == "new"
    assert [p.name for p in tmp_path.iterdir()] == ["script.json"]
