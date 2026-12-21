import sys

from reelforge.core import Settings
from reelforge.modules.notifications.infra.macos import macos
from reelforge.modules.notifications.infra.webhook import webhook
from reelforge.modules.notifications.ports import Channel


def channels_of(settings: Settings, platform: str = sys.platform) -> list[Channel]:
    selected: list[Channel] = []
    if settings.webhook_url:
        selected.append(webhook(settings.webhook_url, settings.webhook_secret))
    if settings.macos_notify and platform == "darwin":
        selected.append(macos())
    return selected
