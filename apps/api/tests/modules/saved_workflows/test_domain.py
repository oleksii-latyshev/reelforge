import pytest

from reelforge.modules.saved_workflows.domain import MAX_NAME_LENGTH, free_name


@pytest.mark.parametrize(
    ("name", "taken", "expected"),
    [
        ("Reel", frozenset(), "Reel"),
        ("Reel", frozenset({"Reel"}), "Reel 2"),
        ("reel", frozenset({"Reel", "REEL 2"}), "reel 3"),
        ("x" * MAX_NAME_LENGTH, frozenset({"x" * MAX_NAME_LENGTH}), "x" * 98 + " 2"),
    ],
    ids=["free", "taken", "taken in any case", "long name keeps the limit"],
)
def test_a_taken_name_gets_the_first_free_number(
    name: str, taken: frozenset[str], expected: str
) -> None:
    assert free_name(name, taken) == expected
