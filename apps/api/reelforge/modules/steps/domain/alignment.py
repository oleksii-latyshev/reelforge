import re
from collections.abc import Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher

from reelforge.modules.providers import Word

WRITTEN_WORD = re.compile(r"[^\s\u2013\u2014]+(?:\s*[\u2013\u2014]+)?")


@dataclass(frozen=True)
class Span:
    written: list[str]
    heard: list[Word]


def written_words(narration: str) -> list[str]:
    return WRITTEN_WORD.findall(narration)


def sound(text: str) -> str:
    return "".join(letter for letter in text.lower() if letter.isalnum())


def matched_spans(written: list[str], heard: list[Word]) -> list[Span]:
    matcher = SequenceMatcher(
        None,
        [sound(text) for text in written],
        [sound(word.text) for word in heard],
        autojunk=False,
    )
    spans: list[Span] = []
    unheard: list[str] = []
    for kind, first, last, heard_first, heard_last in matcher.get_opcodes():
        if kind == "equal":
            found = [
                Span([text], [word])
                for text, word in zip(
                    written[first:last], heard[heard_first:heard_last], strict=True
                )
            ]
        elif kind == "replace":
            found = [Span(written[first:last], heard[heard_first:heard_last])]
        elif kind == "delete" and spans:
            before = spans.pop()
            found = [Span([*before.written, *written[first:last]], before.heard)]
        elif kind == "delete":
            unheard = written[first:last]
            continue
        else:
            continue
        found[0] = Span([*unheard, *found[0].written], found[0].heard)
        unheard = []
        spans += found
    return spans


def timed(span: Span) -> list[Word]:
    start, end = span.heard[0].start, span.heard[-1].end
    weights = [max(len(sound(text)), 1) for text in span.written]
    edges = [
        start + (end - start) * sum(weights[:count]) / sum(weights) for count in range(len(weights))
    ]
    return [
        Word(text=text, start=word_start, end=word_end)
        for text, word_start, word_end in zip(span.written, edges, [*edges[1:], end], strict=True)
    ]


def align(narration: str, heard: Sequence[Word]) -> list[Word]:
    spans = matched_spans(written_words(narration), list(heard))
    return [word for span in spans for word in timed(span)]
