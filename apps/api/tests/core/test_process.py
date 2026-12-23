import sys

import pytest

from reelforge.core import process

ALLOCATED = 60 * 1024**2


def python(code: str) -> list[str]:
    return [sys.executable, "-c", code]


def test_the_exit_code_and_output_are_returned() -> None:
    command = python("import sys; print('out'); print('err', file=sys.stderr); sys.exit(3)")

    result = process.run_command(command)

    assert (result.args, result.returncode) == (command, 3)
    assert (result.stdout, result.stderr) == ("out\n", "err\n")


def test_output_larger_than_a_pipe_does_not_hang() -> None:
    size = 4 * 1024**2

    result = process.run_command(
        python(f"import sys; sys.stdout.write('o' * {size}); sys.stderr.write('e' * {size})")
    )

    assert (len(result.stdout), len(result.stderr)) == (size, size)


def test_the_largest_child_is_kept_until_reset() -> None:
    process.reset_child_peak()

    process.run_command(python(f"bytearray(b'x') * {ALLOCATED}"))
    largest = process.child_peak()
    process.run_command(python("pass"))

    assert largest >= ALLOCATED
    assert process.child_peak() >= largest
    process.reset_child_peak()
    assert process.child_peak() == 0


def test_a_missing_binary_is_not_hidden() -> None:
    with pytest.raises(FileNotFoundError):
        process.run_command(["reelforge-no-such-binary"])
