import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from reelforge.core import connect, register_api_errors
from reelforge.modules.jobs import JobFolders, JobService, SqliteJobStore, job_routes

POLL_SECONDS = 0.01


@pytest.fixture
def jobs(tmp_path: Path) -> Path:
    return tmp_path / "jobs"


@pytest.fixture
def store(jobs: Path) -> SqliteJobStore:
    return SqliteJobStore(lambda: connect(jobs / "reelforge.db"))


@pytest.fixture
def db(store: SqliteJobStore, jobs: Path) -> Iterator[sqlite3.Connection]:
    store.node_runs("none")
    database = connect(jobs / "reelforge.db")
    yield database
    database.close()


@pytest.fixture
def client(jobs: Path, store: SqliteJobStore) -> Iterator[TestClient]:
    app = FastAPI()
    register_api_errors(app)
    app.include_router(job_routes(JobService(store, JobFolders(jobs), POLL_SECONDS)))
    with TestClient(app) as client:
        yield client
