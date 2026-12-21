from pathlib import Path

from reelforge.core import DEFAULT_API_URL, Settings
from reelforge.core.settings import DEFAULT_JOBS


def test_an_empty_environment_gives_the_defaults() -> None:
    settings = Settings.from_environment({})

    assert settings.jobs == DEFAULT_JOBS
    assert settings.api_url == DEFAULT_API_URL
    assert settings.comfyui_home == Path.home() / "ComfyUI"
    assert settings.keys == {}
    assert (settings.webhook_url, settings.webhook_secret, settings.macos_notify) == (
        None,
        None,
        False,
    )


def test_the_environment_sets_every_field() -> None:
    settings = Settings.from_environment(
        {
            "REELFORGE_JOBS": "/data/jobs",
            "REELFORGE_API_URL": "http://api:9000",
            "REELFORGE_COMFYUI": "/opt/comfy",
            "FAL_KEY": "fal",
            "REPLICATE_API_TOKEN": "",
            "UNRELATED": "x",
            "REELFORGE_WEBHOOK_URL": "http://hook",
            "REELFORGE_WEBHOOK_SECRET": "shh",
            "REELFORGE_MACOS_NOTIFY": "1",
        }
    )

    assert settings.jobs == Path("/data/jobs")
    assert settings.api_url == "http://api:9000"
    assert settings.comfyui_home == Path("/opt/comfy")
    assert settings.keys == {"FAL_KEY": "fal"}
    assert (settings.webhook_url, settings.webhook_secret, settings.macos_notify) == (
        "http://hook",
        "shh",
        True,
    )
