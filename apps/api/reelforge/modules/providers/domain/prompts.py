CAMERA_PHRASES = {
    "push_in": "slow, steady camera push-in toward the subject",
    "pan_left": "slow, steady camera pan to the left",
    "pan_right": "slow, steady camera pan to the right",
}


def motion_prompt(move: str) -> str:
    return f"{CAMERA_PHRASES[move]}; subtle natural motion, no cuts, keep the style of the image"
