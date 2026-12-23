import os
import subprocess
import sys
import tempfile

PEAK_UNIT = 1 if sys.platform == "darwin" else 1024

child_peaks: list[int] = []


def reset_child_peak() -> None:
    child_peaks.clear()


def child_peak() -> int:
    return max(child_peaks, default=0)


def run_command(command: list[str]) -> subprocess.CompletedProcess[str]:
    with tempfile.TemporaryFile("w+") as stdout, tempfile.TemporaryFile("w+") as stderr:
        process = subprocess.Popen(command, stdout=stdout, stderr=stderr)  # noqa: S603
        try:
            _, status, usage = os.wait4(process.pid, 0)
        except BaseException:
            process.kill()
            process.wait()
            raise
        process.returncode = os.waitstatus_to_exitcode(status)
        child_peaks.append(usage.ru_maxrss * PEAK_UNIT)
        stdout.seek(0)
        stderr.seek(0)
        return subprocess.CompletedProcess(
            command, process.returncode, stdout.read(), stderr.read()
        )
