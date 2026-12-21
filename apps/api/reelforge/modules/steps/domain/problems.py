from pydantic import ValidationError


class NarrationLengthError(ValueError):
    def __init__(self, words: int, seconds: float, limits: tuple[int, int], change: int) -> None:
        minimum, maximum = limits
        direction = "longer" if change > 0 else "shorter"
        super().__init__(
            f"the narration has {words} words in total, about {seconds:.0f} s "
            f"spoken; it needs {minimum}\u2013{maximum} words, so make each scene's narration "
            f"about {abs(change)} words {direction}"
        )


class WeakestSceneError(ValueError):
    def __init__(self, weakest: int, scenes: int) -> None:
        super().__init__(f"weakest_scene is {weakest}, but the script has {scenes} scenes")


def problems_summary(error: ValueError) -> str:
    if not isinstance(error, ValidationError):
        return str(error)
    problems = []
    for item in error.errors(include_url=False):
        where = ".".join(str(part) for part in item["loc"])
        problems.append(f"{where}: {item['msg']}" if where else item["msg"])
    return "; ".join(problems)
