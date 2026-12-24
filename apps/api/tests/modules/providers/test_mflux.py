import pytest

from reelforge.core import GB, MacProfile, Settings
from reelforge.modules.providers.infra.local.mflux import decodes_in_tiles


@pytest.mark.parametrize(("memory_gb", "in_tiles"), [(16, True), (18, True), (24, False)])
def test_flux1_decodes_in_tiles_only_when_a_whole_picture_does_not_fit(
    memory_gb: int, in_tiles: bool
) -> None:
    mac = MacProfile(chip="Apple M9", memory=memory_gb * GB)

    assert decodes_in_tiles(mac.peak_limit) is in_tiles


def test_flux1_decodes_in_tiles_on_an_unknown_mac() -> None:
    assert decodes_in_tiles(Settings().mac.peak_limit)
