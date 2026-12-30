"""Per-project translations of operator screen text. Mirrors shared/translations.ts."""

from typing import Any

from station.core.wire import InputError, has_control, text_length

# Screen languages match the app's language picker (apps/hmi/src/i18n.ts).
SCREEN_LANGUAGES = ("en", "fr")
TRANSLATION_LIMITS = {"entries": 2000, "text": 500}


def _printable(value: str) -> bool:
    return text_length(value) <= TRANSLATION_LIMITS["text"] and not has_control(value)


# Empty translations are dropped and a block without languages is left out of the layout.
def parse_translations(value: Any) -> dict[str, Any] | None:
    if value is None:
        return None
    if not isinstance(value, dict) or sorted(value) != ["languages", "texts"]:
        raise InputError("Expected fields: languages, texts")
    languages, texts = value["languages"], value["texts"]
    if (
        not isinstance(languages, list)
        or not all(isinstance(lang, str) and lang in SCREEN_LANGUAGES for lang in languages)
        or len(set(languages)) != len(languages)
    ):
        raise InputError(
            f"Translation languages must be distinct codes from: {', '.join(SCREEN_LANGUAGES)}"
        )
    if not isinstance(texts, dict):
        raise InputError("Translation texts must be an object")
    limit = TRANSLATION_LIMITS["text"]
    if len(texts) > TRANSLATION_LIMITS["entries"]:
        raise InputError(f"Use up to {TRANSLATION_LIMITS['entries']} translated texts")
    kept: dict[str, dict[str, str]] = {}
    for source, row in texts.items():
        if not source.strip() or source != source.strip() or not _printable(source):
            raise InputError(
                f"Translated texts must be 1–{limit} printable characters without outer spaces"
            )
        if not isinstance(row, dict):
            raise InputError(f'Translations of "{source}" must be an object')
        words: dict[str, str] = {}
        for lang, word in row.items():
            if lang not in languages:
                raise InputError(
                    f'Translations of "{source}" use a language that is not enabled: {lang}'
                )
            if not isinstance(word, str) or not _printable(word):
                raise InputError(
                    f'Translations of "{source}" must be up to {limit} printable characters'
                )
            if word.strip():
                words[lang] = word.strip()
        if words:
            kept[source] = words
    return {"languages": list(languages), "texts": kept} if languages else None
