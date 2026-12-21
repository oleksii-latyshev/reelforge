from reelforge.shared import JsonValue

type Job = dict[str, JsonValue]

MAX_WAIT_SECONDS = 3600
FINISHED = ("done", "failed", "waiting")

INSTRUCTIONS = """\
Reelforge turns a topic into a narrated vertical video (1080x1920 MP4) on the user's Mac with local
models. A job runs seven steps in order: script, keyframes, depth, voice, subtitles, motion,
assemble. One job takes several minutes, and jobs run one at a time in a queue.

Typical use: create_job, then wait_for_job until the status is `done` or `failed`, then get_video.
A failed job names the failed step and its `error`; fix the cause it states, then retry_job. A job
`waiting` has a Review step: read the script's scenes with get_job, and call approve_script when the
user agrees. To change one scene of a finished job, read its scenes with get_job and call
regenerate_scene.
"""


def is_finished(job: Job) -> bool:
    return job["status"] in FINISHED


def video_of(job: Job) -> str | None:
    video = job.get("video")
    return video if isinstance(video, str) and video else None
