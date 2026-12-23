from pathlib import Path

import pytest

from reelforge.modules.providers import ImageError
from reelforge.modules.steps import (
    KeyframesRequest,
    keyframe_path,
    read_script,
    run_keyframes,
    write_script,
)
from reelforge.modules.steps.domain.rendering import KEYFRAME_HEIGHT, KEYFRAME_WIDTH
from tests.modules.steps.builders import write_job
from tests.modules.steps.fakes import FakeImages


def draw_keyframes(root: Path, images: FakeImages) -> list[Path]:
    return run_keyframes(KeyframesRequest(root / "script", root / "keyframes", images))


def test_every_scene_gets_a_keyframe(tmp_path: Path) -> None:
    write_job(tmp_path, scenes=7)
    images = FakeImages()

    paths = draw_keyframes(tmp_path, images)

    assert paths == [tmp_path / "keyframes" / f"scene-{n:02d}.png" for n in range(1, 8)]
    assert sorted((tmp_path / "keyframes").iterdir()) == paths
    assert paths[1].read_bytes() == (
        b"png:a small orange cartoon octopus. scene 2. "
        b"soft 3D illustration, warm light, vertical composition."
    )
    [(requests, width, height)] = images.calls
    assert (width, height) == (KEYFRAME_WIDTH, KEYFRAME_HEIGHT) == (576, 1024)
    assert [request.seed for request in requests] == [42] * 7


def test_a_scene_is_drawn_with_its_own_seed(tmp_path: Path) -> None:
    write_job(tmp_path)
    script = read_script(tmp_path / "script")
    script.scenes[2].seed = 44
    write_script(script, tmp_path / "script")
    images = FakeImages()

    draw_keyframes(tmp_path, images)

    [(requests, _, _)] = images.calls
    assert [request.seed for request in requests] == [42, 42, 44, 42, 42, 42]


def test_existing_keyframes_are_kept(tmp_path: Path) -> None:
    write_job(tmp_path)
    first = keyframe_path(tmp_path / "keyframes", 1)
    first.parent.mkdir()
    first.write_bytes(b"drawn before")
    images = FakeImages()

    draw_keyframes(tmp_path, images)

    assert first.read_bytes() == b"drawn before"
    [(requests, _, _)] = images.calls
    assert [request.prompt.split(". ")[1] for request in requests] == [
        f"scene {n}" for n in range(2, 7)
    ]


def test_nothing_is_loaded_when_every_keyframe_exists(tmp_path: Path) -> None:
    write_job(tmp_path)
    draw_keyframes(tmp_path, FakeImages())
    images = FakeImages()

    draw_keyframes(tmp_path, images)

    assert images.calls == []


def test_a_failure_keeps_finished_keyframes(tmp_path: Path) -> None:
    write_job(tmp_path)
    images = FakeImages(fail_after=2)

    with pytest.raises(ImageError, match="out of memory"):
        draw_keyframes(tmp_path, images)

    assert sorted(path.name for path in (tmp_path / "keyframes").iterdir()) == [
        "scene-01.png",
        "scene-02.png",
    ]


def test_two_keyframe_folders_from_one_script_do_not_collide(tmp_path: Path) -> None:
    write_job(tmp_path)
    script = tmp_path / "script"

    first = run_keyframes(KeyframesRequest(script, tmp_path / "keyframes-a", FakeImages()))
    second = run_keyframes(KeyframesRequest(script, tmp_path / "keyframes-b", FakeImages()))

    assert [p.parent.name for p in first] == ["keyframes-a"] * 6
    assert [p.parent.name for p in second] == ["keyframes-b"] * 6
    assert all(p.exists() for p in [*first, *second])


def test_a_style_replaces_the_one_of_the_script(tmp_path: Path) -> None:
    write_job(tmp_path)

    request = KeyframesRequest(
        tmp_path / "script", tmp_path / "keyframes", FakeImages(), style="ink {drawing}."
    )
    paths = run_keyframes(request)

    assert paths[0].read_bytes() == (
        b"png:a small orange cartoon octopus. scene 1. ink {drawing}, vertical composition."
    )


def draw_from_character(root: Path, images: FakeImages, style: str = "") -> list[Path]:
    request = KeyframesRequest(
        root / "script", root / "keyframes", images, style=style, draw_character_first=True
    )
    return run_keyframes(request)


def character_files(root: Path) -> list[Path]:
    return list((root / "keyframes").glob("character-*.png"))


def test_the_character_is_drawn_first_and_every_scene_from_it(tmp_path: Path) -> None:
    write_job(tmp_path)
    images = FakeImages()

    draw_from_character(tmp_path, images)

    [character] = character_files(tmp_path)
    [(first, _, _), (scenes, _, _)] = images.calls
    assert [request.reference for request in first] == [None]
    assert first[0].prompt.startswith("a small orange cartoon octopus. The whole body")
    assert [request.reference for request in scenes] == [character] * 6


def test_a_redrawn_scene_reuses_the_character(tmp_path: Path) -> None:
    write_job(tmp_path)
    paths = draw_from_character(tmp_path, FakeImages())
    [character] = character_files(tmp_path)
    paths[2].unlink()
    images = FakeImages()

    draw_from_character(tmp_path, images)

    [(scenes, _, _)] = images.calls
    assert [request.reference for request in scenes] == [character]


def test_a_new_style_draws_the_character_again(tmp_path: Path) -> None:
    write_job(tmp_path)
    paths = draw_from_character(tmp_path, FakeImages())
    before = character_files(tmp_path)
    paths[0].unlink()

    draw_from_character(tmp_path, FakeImages(), style="ink drawing")

    after = character_files(tmp_path)
    assert len(after) == 1
    assert after != before


def test_other_providers_draw_no_character(tmp_path: Path) -> None:
    write_job(tmp_path)
    images = FakeImages()

    draw_keyframes(tmp_path, images)

    assert character_files(tmp_path) == []
    [(scenes, _, _)] = images.calls
    assert [request.reference for request in scenes] == [None] * 6
