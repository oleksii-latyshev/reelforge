from reelforge.modules.steps.domain.frames import (
    LIKELY,
    FrameVerdict,
    anatomy_question,
    character_question,
    prompt_question,
)
from reelforge.modules.steps.domain.layout import CHARACTER_FILES, keyframe_path
from reelforge.modules.steps.domain.requests import FrameCriticRequest, FrameTurn
from reelforge.modules.steps.infra.documents import read_script


def run_frame_critic(request: FrameCriticRequest) -> list[FrameVerdict]:
    script = read_script(request.script)
    turns = request.turns
    if turns is None:
        turns = [FrameTurn(n, 1, scene.seed) for n, scene in enumerate(script.scenes, start=1)]
    reference = next(iter(request.keyframes.glob(CHARACTER_FILES)), None)
    character = reference.read_bytes() if reference is not None else None
    verdicts = []
    for turn in turns:
        frame = keyframe_path(request.keyframes, turn.scene).read_bytes()
        broken = request.vision.chance_of_yes(anatomy_question(script), [frame])
        shows = request.vision.chance_of_yes(
            prompt_question(script.scenes[turn.scene - 1]), [frame]
        )
        same = (
            request.vision.chance_of_yes(character_question(), [frame, character])
            if character is not None
            else None
        )
        faults = [broken, 1 - shows] + ([] if same is None else [1 - same])
        verdict = FrameVerdict(
            scene=turn.scene,
            round=turn.round,
            seed=turn.seed,
            broken_anatomy=broken,
            misses_prompt=1 - shows,
            other_character=None if same is None else 1 - same,
            passed=max(faults) <= LIKELY,
        )
        request.on_verdict(verdict)
        verdicts.append(verdict)
    return verdicts
