class McpError(Exception):
    pass


class ApiUnreachableError(McpError):
    def __init__(self, base_url: str, reason: str) -> None:
        super().__init__(
            f"The Reelforge API at {base_url} is not reachable ({reason}). "
            "Start it and the worker with `bun run start` in the Reelforge repository, "
            "or point REELFORGE_API_URL at where it runs."
        )


class ApiAnsweredError(McpError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(f"Reelforge answered {status}: {message}")


class JobFailedError(McpError):
    def __init__(self) -> None:
        super().__init__(
            "The job failed, so it has no video. Read the failed step's error, fix what it "
            "names, then call retry_job."
        )


class JobNotDoneError(McpError):
    def __init__(self, status: object) -> None:
        super().__init__(f"The job is still {status}. Call wait_for_job first.")
