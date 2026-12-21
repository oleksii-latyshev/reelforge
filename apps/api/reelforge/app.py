import sqlite3
from pathlib import Path

from fastapi import FastAPI

from reelforge.core import connect, health_routes, register_api_errors
from reelforge.modules.jobs import JobFolders, JobService, SqliteJobStore, job_routes
from reelforge.modules.saved_workflows import (
    SavedWorkflowService,
    SqliteSavedWorkflowStore,
    saved_workflow_routes,
)
from reelforge.workflow.model import template
from reelforge.workflow_routes import workflow_routes


def create_app(jobs: Path) -> FastAPI:
    app = FastAPI(title="Reelforge")
    register_api_errors(app)

    def connect_database() -> sqlite3.Connection:
        return connect(jobs / "reelforge.db")

    saved_workflows = SavedWorkflowService(
        SqliteSavedWorkflowStore(connect_database), built_in_name=template().name
    )
    job_service = JobService(SqliteJobStore(connect_database), JobFolders(jobs))
    app.include_router(health_routes())
    app.include_router(workflow_routes())
    app.include_router(saved_workflow_routes(saved_workflows))
    app.include_router(job_routes(job_service))
    return app


app = create_app(Path("jobs"))
