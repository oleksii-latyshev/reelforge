REDRAW_STRIDE = 1000
TAKE_STRIDE = 100_000


def drawing_seed(seed: int, take: int, round_number: int = 1) -> int:
    return seed + TAKE_STRIDE * take + REDRAW_STRIDE * (round_number - 1)
