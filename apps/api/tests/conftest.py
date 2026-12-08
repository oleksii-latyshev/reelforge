from pathlib import Path

import pytest

from reelforge.pipeline.script import Scene, Script


@pytest.fixture
def job_dir(tmp_path: Path) -> Path:
    """A job whose `script/script.json` has 6 scenes; scene n narrates 10 + n words."""
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light",
        scenes=[
            Scene(narration=" ".join(["word"] * (10 + n)), image_prompt="a reef")
            for n in range(1, 7)
        ],
    )
    path = tmp_path / "script" / "script.json"
    path.parent.mkdir(parents=True)
    path.write_text(script.model_dump_json())
    return tmp_path
