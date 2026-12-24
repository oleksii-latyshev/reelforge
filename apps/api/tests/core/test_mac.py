from dataclasses import dataclass

import pytest

from reelforge.core import GB, MacProfile, Settings, profile_of


@dataclass(frozen=True)
class FakeHardware:
    memory: int | None
    name: str | None

    def memory_bytes(self) -> int | None:
        return self.memory

    def chip(self) -> str | None:
        return self.name


def a_mac(gb: int) -> MacProfile:
    return profile_of(FakeHardware(gb * GB, "Apple M9 Max"))


@pytest.mark.parametrize(("memory_gb", "limit_gb"), [(8, 5), (16, 11), (24, 16), (64, 44)])
def test_the_limit_follows_the_memory_of_the_mac(memory_gb: int, limit_gb: int) -> None:
    assert a_mac(memory_gb).peak_limit == limit_gb * GB


def test_unknown_hardware_counts_as_a_16_gb_mac() -> None:
    unknown = profile_of(FakeHardware(None, None))

    assert unknown == Settings().mac
    assert unknown.peak_limit == a_mac(16).peak_limit
