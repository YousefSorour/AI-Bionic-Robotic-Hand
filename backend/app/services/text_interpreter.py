"""Stage 1 - Text Interpreter: normalise raw user text so matching is robust.

Arabic users type the same word many ways (with/without diacritics, different alef
forms, taa marbuta vs haa, tatweel). We fold those variants together. This is a
deterministic step: no AI involved.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

# Arabic diacritics (tashkeel) U+064B-U+0652, superscript alef U+0670, Quranic marks.
_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭ]")
_TATWEEL = "ـ"
_ARABIC_CHARS = re.compile(r"[؀-ۿ]")
_LATIN_CHARS = re.compile(r"[A-Za-z]")
# Anything that is not a letter or digit (Arabic or Latin) becomes a space.
_NON_WORD = re.compile(r"[^\w]+", re.UNICODE)

_CHAR_MAP = str.maketrans(
    {
        "أ": "ا",
        "إ": "ا",
        "آ": "ا",
        "ٱ": "ا",
        "ى": "ي",
        "ة": "ه",
        "ؤ": "و",
        "ئ": "ي",
        # Arabic-Indic and Eastern Arabic-Indic digits -> ASCII
        **{chr(0x0660 + i): str(i) for i in range(10)},
        **{chr(0x06F0 + i): str(i) for i in range(10)},
    }
)


@dataclass(frozen=True)
class NormalizedText:
    original: str
    normalized: str
    tokens: tuple[str, ...]
    language: str  # "ar", "en" or "unknown"


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = _DIACRITICS.sub("", text).replace(_TATWEEL, "")
    text = text.translate(_CHAR_MAP).lower()
    text = _NON_WORD.sub(" ", text).replace("_", " ")
    return " ".join(text.split())


def detect_language(text: str) -> str:
    arabic = len(_ARABIC_CHARS.findall(text))
    latin = len(_LATIN_CHARS.findall(text))
    if arabic == 0 and latin == 0:
        return "unknown"
    return "ar" if arabic >= latin else "en"


def interpret_text(text: str) -> NormalizedText:
    normalized = normalize(text)
    return NormalizedText(
        original=text,
        normalized=normalized,
        tokens=tuple(normalized.split()),
        language=detect_language(text),
    )
