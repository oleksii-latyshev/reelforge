from collections.abc import Callable

OnScene = Callable[[], None]


def no_progress() -> None:
    pass
