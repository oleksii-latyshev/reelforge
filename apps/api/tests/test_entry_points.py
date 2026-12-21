import subprocess
import sys
from collections.abc import Callable

import pytest

from reelforge import cli, mcp_server, worker


@pytest.mark.parametrize("entry", [cli.main, worker.main, mcp_server.main])
def test_every_entry_point_prints_its_help(
    entry: Callable[[list[str]], object], capsys: pytest.CaptureFixture[str]
) -> None:
    with pytest.raises(SystemExit) as stopped:
        entry(["--help"])

    assert stopped.value.code == 0
    assert "usage:" in capsys.readouterr().out


def test_the_entry_points_import_no_apple_only_library() -> None:
    code = (
        "import sys, reelforge.app, reelforge.worker, reelforge.cli, reelforge.mcp_server;"
        "banned = {'mlx', 'mflux', 'torch', 'transformers', 'mlx_audio', 'mlx_whisper'};"
        "print(sorted(m for m in sys.modules if m.split('.')[0] in banned))"
    )

    result = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    )

    assert result.stdout.strip() == "[]"
