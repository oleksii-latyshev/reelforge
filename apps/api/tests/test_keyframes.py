from collections.abc import Iterator, Sequence
from pathlib import Path

import pytest

from reelforge.pipeline.keyframes import HEIGHT, WIDTH, keyframe_path, run
from reelforge.pipeline.script import Scene, Script, read_script, write_script
from reelforge.providers.image import ImageError, ImageRequest


class FakeImages:
    """Yields `png:<prompt>` for each request and records every call."""

    def __init__(self, fail_after: int | None = None) -> None:
        self.fail_after = fail_after
        self.calls: list[tuple[list[ImageRequest], int, int]] = []

    def draw(self, requests: Sequence[ImageRequest], width: int, height: int) -> Iterator[bytes]:
        self.calls.append((list(requests), width, height))
        for number, request in enumerate(requests):
            if number == self.fail_after:
                raise ImageError("out of memory")
            yield f"png:{request.prompt}".encode()

    def unload(self) -> None:
        pass


def write_job(job_dir: Path, scenes: int = 6) -> None:
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light.",
        scenes=[
            Scene(narration=" ".join(["octopus"] * 15), image_prompt=f"scene {n}.")
            for n in range(1, scenes + 1)
        ],
    )
    write_script(script, job_dir / "script")


def run_keyframes(root: Path, images: FakeImages) -> list[Path]:
    return run(root / "script", root / "keyframes", images)


def test_every_scene_gets_a_keyframe(tmp_path: Path) -> None:
    write_job(tmp_path, scenes=7)
    images = FakeImages()

    paths = run_keyframes(tmp_path, images)

    assert paths == [tmp_path / "keyframes" / f"scene-{n:02d}.png" for n in range(1, 8)]
    assert sorted((tmp_path / "keyframes").iterdir()) == paths
    assert paths[1].read_bytes() == (
        b"png:a small orange cartoon octopus. scene 2. "
        b"soft 3D illustration, warm light, vertical composition."
    )
    [(requests, width, height)] = images.calls
    assert (width, height) == (WIDTH, HEIGHT) == (576, 1024)
    assert [request.seed for request in requests] == [42] * 7


def test_a_scene_is_drawn_with_its_own_seed(tmp_path: Path) -> None:
    write_job(tmp_path)
    script = read_script(tmp_path / "script")
    script.scenes[2].seed = 44
    write_script(script, tmp_path / "script")
    images = FakeImages()

    run_keyframes(tmp_path, images)

    [(requests, _, _)] = images.calls
    assert [request.seed for request in requests] == [42, 42, 44, 42, 42, 42]


def test_existing_keyframes_are_kept(tmp_path: Path) -> None:
    write_job(tmp_path)
    first = keyframe_path(tmp_path / "keyframes", 1)
    first.parent.mkdir()
    first.write_bytes(b"drawn before")
    images = FakeImages()

    run_keyframes(tmp_path, images)

    assert first.read_bytes() == b"drawn before"
    [(requests, _, _)] = images.calls
    assert [request.prompt.split(". ")[1] for request in requests] == [
        f"scene {n}" for n in range(2, 7)
    ]


def test_nothing_is_loaded_when_every_keyframe_exists(tmp_path: Path) -> None:
    write_job(tmp_path)
    run_keyframes(tmp_path, FakeImages())
    images = FakeImages()

    run_keyframes(tmp_path, images)

    assert images.calls == []


def test_a_failure_keeps_finished_keyframes(tmp_path: Path) -> None:
    write_job(tmp_path)
    images = FakeImages(fail_after=2)

    with pytest.raises(ImageError, match="out of memory"):
        run_keyframes(tmp_path, images)

    assert sorted(path.name for path in (tmp_path / "keyframes").iterdir()) == [
        "scene-01.png",
        "scene-02.png",
    ]


def test_two_keyframe_folders_from_one_script_do_not_collide(tmp_path: Path) -> None:
    write_job(tmp_path)
    script = tmp_path / "script"

    first = run(script, tmp_path / "keyframes-a", FakeImages())
    second = run(script, tmp_path / "keyframes-b", FakeImages())

    assert [p.parent.name for p in first] == ["keyframes-a"] * 6
    assert [p.parent.name for p in second] == ["keyframes-b"] * 6
    assert all(p.exists() for p in [*first, *second])


def test_a_style_replaces_the_one_of_the_script(tmp_path: Path) -> None:
    write_job(tmp_path)

    paths = run(tmp_path / "script", tmp_path / "keyframes", FakeImages(), style="ink {drawing}.")

    assert paths[0].read_bytes() == (
        b"png:a small orange cartoon octopus. scene 1. ink {drawing}, vertical composition."
    )
