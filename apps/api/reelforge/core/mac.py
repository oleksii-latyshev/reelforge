import subprocess
import sys
from dataclasses import dataclass
from typing import Protocol

GB = 1024**3
MEMORY_OF_THE_SMALLEST_SUPPORTED_MAC = 16 * GB
SHARE_FOR_ONE_STEP = 0.7


class Hardware(Protocol):
    def memory_bytes(self) -> int | None: ...

    def chip(self) -> str | None: ...


class ThisComputer:
    def memory_bytes(self) -> int | None:
        value = sysctl("hw.memsize")
        return int(value) if value is not None and value.isdigit() else None

    def chip(self) -> str | None:
        return sysctl("machdep.cpu.brand_string")


def sysctl(name: str) -> str | None:
    if sys.platform != "darwin":
        return None
    result = subprocess.run(  # noqa: S603
        ["/usr/sbin/sysctl", "-n", name], capture_output=True, text=True, check=False
    )
    return result.stdout.strip() or None


@dataclass(frozen=True)
class MacProfile:
    chip: str
    memory: int

    @property
    def peak_limit(self) -> int:
        return int(self.memory * SHARE_FOR_ONE_STEP / GB) * GB


UNKNOWN_MAC = MacProfile(chip="unknown chip", memory=MEMORY_OF_THE_SMALLEST_SUPPORTED_MAC)
MAC_IN_USE = [UNKNOWN_MAC]


def profile_of(hardware: Hardware) -> MacProfile:
    return MacProfile(
        chip=hardware.chip() or UNKNOWN_MAC.chip,
        memory=hardware.memory_bytes() or UNKNOWN_MAC.memory,
    )


def use_mac(profile: MacProfile) -> None:
    MAC_IN_USE[:] = [profile]


def this_mac() -> MacProfile:
    return MAC_IN_USE[0]
