import pytest

from reelforge.core import GB, MacProfile, use_mac
from reelforge.modules.steps import StepMetrics
from reelforge.modules.workflows import Progress
from reelforge.modules.workflows.service.engine import report_done


@pytest.mark.parametrize(("memory_gb", "warned"), [(16, True), (24, False)])
def test_a_step_is_warned_about_only_above_the_limit_of_this_mac(
    memory_gb: int, warned: bool
) -> None:
    use_mac(MacProfile(chip="Apple M9", memory=memory_gb * GB))
    lines: list[str] = []

    report_done("keyframes", StepMetrics("done", 1.0, 12 * GB), Progress(report=lines.append))

    assert any("over the 11 GB" in line for line in lines) is warned
