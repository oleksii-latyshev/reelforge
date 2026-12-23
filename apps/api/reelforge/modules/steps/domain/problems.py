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


class UnfinishedNarrationError(ValueError):
    def __init__(self, ending: str, max_chars: int) -> None:
        super().__init__(
            f'the narration stops in mid-sentence, at "{ending}"; write shorter sentences that '
            f"end before {max_chars} characters"
        )


class RepeatedShotError(ValueError):
    def __init__(self, scenes: list[int]) -> None:
        numbers = ", ".join(str(number) for number in scenes)
        super().__init__(
            f"these scenes have the same shot as the scene before them: {numbers}; "
            "give each of them another shot"
        )


class TooFewShotsError(ValueError):
    def __init__(self, different: int, minimum: int) -> None:
        super().__init__(
            f"the scenes have {different} different shots; use at least {minimum} different ones"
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
