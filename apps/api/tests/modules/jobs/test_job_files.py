from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.modules.jobs.builders import (
    create,
)


def test_files_are_served_from_the_job_folder(client: TestClient, jobs: Path) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / job_id / "assemble" / "final.mp4").write_bytes(b"video")

    response = client.get(f"/api/jobs/{job_id}/files/assemble/final.mp4")

    assert (response.status_code, response.content) == (200, b"video")
    assert response.headers["cache-control"] == "no-cache"


@pytest.mark.parametrize(
    "path",
    [
        "missing.txt",
        "assemble",
        "../secret.txt",
        "%2e%2e/secret.txt",
        "..%2fsecret.txt",
        "assemble/../../secret.txt",
        "%2Fetc/passwd",
        "/etc/passwd",
        "link/secret.txt",
        "link-file",
        "bad%00name",
    ],
)
def test_files_outside_the_job_folder_or_missing_are_404(
    client: TestClient, jobs: Path, path: str
) -> None:
    job_id = create(client)
    (jobs / job_id / "assemble").mkdir(parents=True)
    (jobs / "secret.txt").write_text("secret")
    (jobs / job_id / "link").symlink_to(jobs, target_is_directory=True)
    (jobs / job_id / "link-file").symlink_to(jobs / "secret.txt")

    response = client.get(f"/api/jobs/{job_id}/files/{path}")

    assert response.status_code == 404
    assert b"secret" not in response.content


def test_a_missing_file_answers_with_its_code(client: TestClient) -> None:
    job_id = create(client)

    response = client.get(f"/api/jobs/{job_id}/files/missing.txt")

    assert (response.status_code, response.json()["code"]) == (404, "job_file_not_found")


def test_files_of_an_unknown_job_are_404(client: TestClient, jobs: Path) -> None:
    (jobs / "secret.txt").parent.mkdir(parents=True, exist_ok=True)
    (jobs / "secret.txt").write_text("secret")

    assert client.get("/api/jobs/../files/secret.txt").status_code == 404
    assert client.get("/api/jobs/nope/files/secret.txt").json()["code"] == "job_not_found"
