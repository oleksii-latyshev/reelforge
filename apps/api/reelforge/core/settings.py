import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Self

from reelforge.core.mac import UNKNOWN_MAC, MacProfile, ThisComputer, profile_of

ELEVENLABS_KEY = "ELEVENLABS_API_KEY"
FAL_KEY = "FAL_KEY"
REPLICATE_KEY = "REPLICATE_API_TOKEN"
PROVIDER_KEYS = (ELEVENLABS_KEY, FAL_KEY, REPLICATE_KEY)

JOBS_VARIABLE = "REELFORGE_JOBS"
API_URL_VARIABLE = "REELFORGE_API_URL"
COMFYUI_VARIABLE = "REELFORGE_COMFYUI"
WEBHOOK_URL_VARIABLE = "REELFORGE_WEBHOOK_URL"
WEBHOOK_SIGNING_VARIABLE = "REELFORGE_WEBHOOK_SECRET"
MACOS_NOTIFY_VARIABLE = "REELFORGE_MACOS_NOTIFY"

DEFAULT_JOBS = Path(__file__).resolve().parents[2] / "jobs"
DEFAULT_API_URL = "http://127.0.0.1:8000"


@dataclass(frozen=True)
class Settings:
    jobs: Path = DEFAULT_JOBS
    api_url: str = DEFAULT_API_URL
    comfyui_home: Path = field(default_factory=lambda: Path.home() / "ComfyUI")
    keys: Mapping[str, str] = field(default_factory=dict)
    webhook_url: str | None = None
    webhook_secret: str | None = None
    macos_notify: bool = False
    mac: MacProfile = UNKNOWN_MAC

    @classmethod
    def from_environment(cls, env: Mapping[str, str] | None = None) -> Self:
        source = os.environ if env is None else env
        return cls(
            jobs=Path(source.get(JOBS_VARIABLE) or DEFAULT_JOBS),
            api_url=source.get(API_URL_VARIABLE) or DEFAULT_API_URL,
            comfyui_home=Path(source.get(COMFYUI_VARIABLE) or Path.home() / "ComfyUI").expanduser(),
            keys={name: source[name] for name in PROVIDER_KEYS if source.get(name)},
            webhook_url=source.get(WEBHOOK_URL_VARIABLE) or None,
            webhook_secret=source.get(WEBHOOK_SIGNING_VARIABLE) or None,
            macos_notify=source.get(MACOS_NOTIFY_VARIABLE) == "1",
            mac=profile_of(ThisComputer()),
        )
