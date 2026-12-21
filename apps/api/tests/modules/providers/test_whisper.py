from reelforge.modules.providers.domain.media import Word
from reelforge.modules.providers.infra.local.whisper import WhisperProvider, words


def test_whisper_segments_become_words() -> None:
    result = {
        "text": " Octopuses have three hearts.",
        "segments": [
            {"words": [{"word": " Octopuses", "start": 0.0, "end": 0.62, "probability": 0.9}]},
            {
                "words": [
                    {"word": " have", "start": 0.62, "end": 0.8},
                    {"word": " ", "start": 0.8, "end": 0.8},
                ]
            },
            {"text": "no words"},
        ],
    }

    assert words(result) == [
        Word(text="Octopuses", start=0.0, end=0.62),
        Word(text="have", start=0.62, end=0.8),
    ]


def test_unloading_a_model_that_was_never_loaded_is_a_no_op() -> None:
    WhisperProvider().unload()
