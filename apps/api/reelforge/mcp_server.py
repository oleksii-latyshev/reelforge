import argparse
import asyncio
import logging
from pathlib import Path

import httpx

from reelforge.core import DEFAULT_API_URL, Settings
from reelforge.modules.mcp import HttpReelforgeApi, JobWatcher, build_server


async def serve(api_url: str, jobs: Path) -> None:
    async with httpx.AsyncClient(base_url=api_url, timeout=30) as client:
        api = HttpReelforgeApi(client)
        await build_server(api, JobWatcher(api, jobs)).run_stdio_async()


def main(argv: list[str] | None = None) -> None:
    settings = Settings.from_environment()
    parser = argparse.ArgumentParser(
        description="Run the Reelforge MCP server on stdio; it drives the Reelforge HTTP API."
    )
    parser.add_argument(
        "--api-url",
        default=settings.api_url,
        help=f"the API's base URL (default: $REELFORGE_API_URL or {DEFAULT_API_URL})",
    )
    parser.add_argument(
        "--jobs",
        type=Path,
        default=settings.jobs,
        help="the API's job folder, to report video paths (default: $REELFORGE_JOBS or "
        "apps/api/jobs)",
    )
    args = parser.parse_args(argv)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    asyncio.run(serve(args.api_url, args.jobs))
