import json
import wave
from pathlib import Path

from reelforge.modules.steps import Script, write_script
from reelforge.modules.steps.domain.script import Scene
from reelforge.modules.steps.domain.shots import SHOTS


def write_job(job_dir: Path, scenes: int = 6) -> None:
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light.",
        scenes=[
            Scene(narration=" ".join(["octopus"] * 15), image_prompt=f"scene {n}.")
            for n in range(1, scenes + 1)
        ],
    )
    write_script(script, job_dir / "script")


def write_job_script(job_dir: Path, scenes: int = 6) -> None:
    script = Script(
        topic="Why octopuses have three hearts",
        character="a small orange cartoon octopus",
        style="soft 3D illustration, warm light",
        scenes=[Scene(narration="Three hearts.", image_prompt="a reef")] * scenes,
    )
    path = job_dir / "script" / "script.json"
    path.parent.mkdir(parents=True)
    path.write_text(script.model_dump_json(), encoding="utf-8")


def write_wav(path: Path, seconds: float, rate: int = 24000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(rate)
        audio.writeframes(b"\0\0" * round(seconds * rate))


def write_voice(job_dir: Path) -> None:
    (job_dir / "voice").mkdir()
    for n in range(1, 7):
        (job_dir / "voice" / f"scene-{n:02d}.wav").touch()


def draft_scenes(narration: str, image_prompt: str, count: int) -> list[dict[str, str]]:
    return [
        {
            "narration": narration,
            "shot": SHOTS[number % len(SHOTS)],
            "image_prompt": image_prompt,
        }
        for number in range(count)
    ]


def draft(scenes: int = 6, words_per_scene: int = 15, word: str = "octopus") -> str:
    narration = " ".join([word] * words_per_scene) + "."
    return json.dumps(
        {
            "character": "a small orange cartoon octopus",
            "style": "soft 3D illustration, warm light",
            "scenes": draft_scenes(narration, "a reef", scenes),
        }
    )


def draft_with_narration(narration: str) -> str:
    answer = json.loads(draft(scenes=7))
    answer["scenes"][3]["narration"] = narration
    return json.dumps(answer)
