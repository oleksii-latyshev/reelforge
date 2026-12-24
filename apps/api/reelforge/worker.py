import argparse
import logging
import time
from pathlib import Path

from reelforge.core import GB, Settings, connect, use_mac
from reelforge.modules.jobs import SqliteJobStore, run_next
from reelforge.modules.notifications import JobNotifier, channels_of
from reelforge.modules.workflows import default_providers, use_keys

POLL_SECONDS = 1.0

log = logging.getLogger(__name__)


def main(argv: list[str] | None = None) -> int:
    settings = Settings.from_environment()
    parser = argparse.ArgumentParser(description="Run queued Reelforge jobs, one at a time.")
    parser.add_argument(
        "--jobs", type=Path, default=settings.jobs, help="folder for jobs and reelforge.db"
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    use_keys(settings.keys)
    use_mac(settings.mac)
    database = args.jobs / "reelforge.db"
    store = SqliteJobStore(lambda: connect(database))
    providers = default_providers(settings)
    notifier = JobNotifier(store, channels_of(settings))
    log.info(
        "%s, %.0f GB: a step may use %.0f GB",
        settings.mac.chip,
        settings.mac.memory / GB,
        settings.mac.peak_limit / GB,
    )
    log.info("Worker waiting for jobs in %s", database)
    while True:
        if not run_next(store, args.jobs, providers, notifier.job_finished):
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    raise SystemExit(main())
