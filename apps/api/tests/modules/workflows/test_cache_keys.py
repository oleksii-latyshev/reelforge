import json
from pathlib import Path

from reelforge.modules.steps import read_script, write_script
from reelforge.modules.workflows import run_workflow
from tests.modules.workflows.builders import QUIET, drawing
from tests.modules.workflows.fakes import Models, fakes

KEYS = {
    "topic": "ce6ea76519b15d67c3817e082147623e25c4a66ea28678e80b951d55ad7abc7e",
    "script": "2761e9a5b799987559f89a115b3b7874da3869e9b38decfa11fb6d8792ddcb43",
    "keyframes": "ffb53e61a3d381e90c71f0f2cbb8487966d4be4d11c71bd687891f57fd0053bf",
}
SCENE_KEY = "4707568fa3652cb890780f7e290bf8c6bdabeaa093893d601dd2325e1e1070b7"


def test_the_cache_keys_are_those_of_jobs_finished_before_the_workflows_module(
    tmp_path: Path,
) -> None:
    workflow = drawing("keyframes", params={"provider": "mflux"})
    run_workflow(workflow, tmp_path, fakes(Models()), QUIET)
    script = read_script(tmp_path / "script")
    for scene in script.scenes:
        scene.image_prompt = "a coral reef"
    write_script(script, tmp_path / "script")

    run_workflow(workflow, tmp_path, fakes(Models()), QUIET)

    steps = json.loads((tmp_path / "metrics.json").read_text())["steps"]

    assert {name: step["key"] for name, step in steps.items()} == KEYS
    assert steps["keyframes"]["scene_keys"] == [SCENE_KEY] * 6
