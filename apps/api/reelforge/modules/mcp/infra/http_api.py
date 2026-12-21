import httpx

from reelforge.modules.mcp.domain import Job
from reelforge.modules.mcp.errors import ApiAnsweredError, ApiUnreachableError
from reelforge.shared import JsonValue


class HttpReelforgeApi:
    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    async def create_job(self, topic: str, voice: str | None) -> Job:
        body: dict[str, JsonValue] = {"topic": topic}
        if voice is not None:
            body["providers"] = {"voice": voice}
        return await self._job("POST", "/api/jobs", body)

    async def get_job(self, job_id: str) -> Job:
        return await self._job("GET", f"/api/jobs/{job_id}")

    async def list_jobs(self, limit: int) -> JsonValue:
        return await self._call("GET", f"/api/jobs?limit={limit}")

    async def retry_job(self, job_id: str) -> Job:
        return await self._job("POST", f"/api/jobs/{job_id}/retry")

    async def approve_script(self, job_id: str) -> Job:
        return await self._job("POST", f"/api/jobs/{job_id}/review")

    async def regenerate_scene(self, job_id: str, scene: int, image_prompt: str | None) -> Job:
        body: dict[str, JsonValue] | None = (
            None if image_prompt is None else {"image_prompt": image_prompt}
        )
        return await self._job("POST", f"/api/jobs/{job_id}/scenes/{scene}/regenerate", body)

    def video_url(self, job_id: str, video: str) -> str:
        return str(self._client.base_url.join(f"/api/jobs/{job_id}/files/{video}"))

    async def _job(self, method: str, path: str, body: dict[str, JsonValue] | None = None) -> Job:
        job = await self._call(method, path, body)
        if not isinstance(job, dict):
            raise ApiAnsweredError(200, "the answer is not a job")
        return job

    async def _call(
        self, method: str, path: str, body: dict[str, JsonValue] | None = None
    ) -> JsonValue:
        try:
            response = await self._client.request(method, path, json=body)
        except httpx.TransportError as error:
            raise ApiUnreachableError(str(self._client.base_url), type(error).__name__) from error
        if response.is_error:
            try:
                message = response.json()["message"]
            except (ValueError, KeyError, TypeError):
                message = response.text or response.reason_phrase
            raise ApiAnsweredError(response.status_code, message)
        answer: JsonValue = response.json()
        return answer
