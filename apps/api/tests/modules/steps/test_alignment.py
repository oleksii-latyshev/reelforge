import pytest

from reelforge.modules.providers import Word
from reelforge.modules.steps.domain.alignment import align


def heard(*words: str) -> list[Word]:
    return [Word(text=text, start=float(n), end=n + 1.0) for n, text in enumerate(words)]


def timings(narration: str, *words: str) -> list[tuple[str, float, float]]:
    return [(word.text, word.start, word.end) for word in align(narration, heard(*words))]


@pytest.mark.parametrize(
    ("narration", "words", "expected"),
    [
        (
            "The righting reflex.",
            ("the", "writing", "reflex"),
            [("The", 0, 1), ("righting", 1, 2), ("reflex.", 2, 3)],
        ),
        (
            "In mid-air now",
            ("In", "mid", "-air", "now"),
            [("In", 0, 1), ("mid-air", 1, 3), ("now", 3, 4)],
        ),
        (
            "Their light weight helps",
            ("Their", "lightweight", "helps"),
            [("Their", 0, 1), ("light", 1, 1 + 5 / 11), ("weight", 1 + 5 / 11, 2), ("helps", 2, 3)],
        ),
        (
            "Not luck\u2014it\u2019s skill",
            ("Not", "luck.", "It's", "skill"),
            [("Not", 0, 1), ("luck\u2014", 1, 2), ("it\u2019s", 2, 3), ("skill", 3, 4)],
        ),
        ("Bees dance", ("Bees", "um", "dance"), [("Bees", 0, 1), ("dance", 2, 3)]),
        (
            "Bees do dance",
            ("Bees", "dance"),
            [("Bees", 0, 2 / 3), ("do", 2 / 3, 1), ("dance", 1, 2)],
        ),
        (
            "So bees dance",
            ("bees", "dance"),
            [("So", 0, 1 / 3), ("bees", 1 / 3, 1), ("dance", 1, 2)],
        ),
        ("Bees dance", (), []),
    ],
    ids=["misheard", "split", "joined", "dash", "extra", "missed", "missed first", "silence"],
)
def test_the_scripts_words_get_the_times_of_the_voice(
    narration: str, words: tuple[str, ...], expected: list[tuple[str, float, float]]
) -> None:
    result = timings(narration, *words)

    assert [text for text, _, _ in result] == [text for text, _, _ in expected]
    assert [time for _, *times in result for time in times] == pytest.approx(
        [time for _, *times in expected for time in times]
    )
