from collections.abc import Callable

from reelforge.modules.notifications.domain import JobEvent

type Channel = Callable[[JobEvent], None]
