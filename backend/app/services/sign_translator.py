"""Stage 3 - Sign Language Translator (deterministic).

Maps a language-independent *intent* (what the user means) to a gesture in the
target sign language, using only the curated library. Keeping this separate from
intent extraction mirrors the real linguistics: understanding Arabic text and
choosing an ESL sign are different problems, and only the second needs a signer's
validation.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.schemas.gesture import Gesture, Intent
from app.services.gesture_engine import GestureEngine


@dataclass(frozen=True)
class Translation:
    intent: Intent
    gesture: Gesture | None  # None -> recognised but not performable
    unsupported_reason_ar: str | None


class SignTranslator:
    def __init__(self, engine: GestureEngine) -> None:
        self.engine = engine

    def translate(self, intent_id: str) -> Translation | None:
        intent = self.engine.get_intent(intent_id)
        if intent is None:
            return None
        if intent.gesture_id is None:
            return Translation(intent, None, intent.unsupported_reason_ar)
        return Translation(intent, self.engine.get_gesture(intent.gesture_id), None)
