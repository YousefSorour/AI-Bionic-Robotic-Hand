"""Stage 2 - Semantic Intent Extractor (deterministic rules tier).

Matches whole-word phrases from the gesture library against the normalised text.
Whole-token matching matters: e.g. the Arabic word "لا" (no) appears *inside*
"السلام", and substring matching would wrongly detect "no" in every salaam.

Confidence = 0.5 + 0.5 * (fraction of the message covered by matched phrases).
A short message that *is* the phrase ("السلام عليكم") scores 1.0; a long sentence
that merely contains a keyword ("انا مش كويس" - "I'm not good") scores lower and is
handed to the LLM tier (if enabled) or rejected, instead of being executed blindly.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from app.schemas.gesture import Intent
from app.services.text_interpreter import NormalizedText, normalize


@dataclass(frozen=True)
class RuleMatch:
    intent_ids: list[str]  # distinct intents detected, in order of appearance
    confidence: float
    matched_phrases: list[str] = field(default_factory=list)


class RuleIntentMatcher:
    def __init__(self, intents: list[Intent]) -> None:
        # phrase tokens -> intent_id. Longest phrases are tried first.
        table: dict[tuple[str, ...], str] = {}
        for intent in intents:
            for phrase in [*intent.phrases.ar, *intent.phrases.en]:
                tokens = tuple(normalize(phrase).split())
                if not tokens:
                    continue
                existing = table.get(tokens)
                if existing is not None and existing != intent.intent_id:
                    raise ValueError(
                        f"phrase '{phrase}' is listed under both {existing} and {intent.intent_id}"
                    )
                table[tokens] = intent.intent_id
        self._phrases = sorted(table.items(), key=lambda kv: len(kv[0]), reverse=True)

    def match(self, text: NormalizedText) -> RuleMatch | None:
        tokens = text.tokens
        if not tokens:
            return None
        claimed = [False] * len(tokens)
        hits: list[tuple[int, str, str]] = []  # (start index, intent_id, phrase)
        for phrase_tokens, intent_id in self._phrases:
            n = len(phrase_tokens)
            for start in range(len(tokens) - n + 1):
                if tokens[start : start + n] == phrase_tokens and not any(claimed[start : start + n]):
                    for i in range(start, start + n):
                        claimed[i] = True
                    hits.append((start, intent_id, " ".join(phrase_tokens)))
        if not hits:
            return None
        hits.sort()
        intent_ids: list[str] = []
        for _, intent_id, _ in hits:
            if intent_id not in intent_ids:
                intent_ids.append(intent_id)
        coverage = sum(claimed) / len(tokens)
        return RuleMatch(
            intent_ids=intent_ids,
            confidence=round(0.5 + 0.5 * coverage, 3),
            matched_phrases=[h[2] for h in hits],
        )
