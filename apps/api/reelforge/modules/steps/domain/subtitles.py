from collections.abc import Sequence
from dataclasses import dataclass

from pydantic import BaseModel

from reelforge.modules.providers import Word

CAPTION_WORDS = 3
CAPTION_HOLD = 0.4
SENTENCE_ENDINGS = ".,!?;:\u2014"


class Subtitles(BaseModel):
    words: list[Word]


@dataclass(frozen=True)
class Caption:
    text: str
    start: float
    end: float


def group_words(words: Sequence[Word]) -> list[list[Word]]:
    groups: list[list[Word]] = []
    current: list[Word] = []
    for word in words:
        current.append(word)
        if len(current) == CAPTION_WORDS or word.text[-1] in SENTENCE_ENDINGS:
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def scene_captions(words: Sequence[Word], offset: float, length: float) -> list[Caption]:
    groups = group_words(words)
    captions = []
    for index, group in enumerate(groups):
        start = group[0].start
        if index + 1 < len(groups):
            end = groups[index + 1][0].start
        else:
            end = min(group[-1].end + CAPTION_HOLD, length)
        if end > start:
            text = " ".join(word.text for word in group)
            captions.append(Caption(text, offset + start, offset + end))
    return captions
