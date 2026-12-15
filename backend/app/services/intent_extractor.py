"""Stage 2 - Semantic Intent Extractor (deterministic rules tier).

Matches whole-word phrases from the gesture library against the normalised text.
Whole-token matching matters: e.g. the Arabic word "لا" (no) appears *inside*
"السلام", and substring matching would wrongly detect "no" in every salaam.

Negation and questions flip meaning ("مش كويس" = not good, "انت كويس؟" = are you
good?), which keyword matching cannot handle. If the message contains a negation word
or a question mark, the rules tier caps its confidence below any sane threshold and
records why, so the LLM decides (or the hand does not move).

Confidence = 0.5 + 0.5 * (fraction of the message covered by matched phrases).
A short message that *is* the phrase ("السلام عليكم") scores 1.0; a long sentence
that merely contains a keyword ("انا مش كويس" - "I'm not good") scores lower and is
handed to the LLM tier (if enabled) or rejected, instead of being executed blindly.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from app.schemas.gesture import Intent
from app.services.text_interpreter import NormalizedText, normalize

# Normalised forms (see text_interpreter.normalize). "don't" normalises to "don t".
NEGATORS = frozenset({
    "مش", "مو", "مب", "ما", "ليس", "لست", "ليست", "مفيش", "مافيش", "بلاش", "لم", "لن", "ولا",
    "not", "never", "don", "dont", "doesn", "didn", "isn", "aren", "wasn", "won", "cannot", "can't",
})
QUESTION_MARKS = ("?", "؟")
QUESTION_WORDS = frozenset({"هل"})
CAUTION_CAP = 0.5  # below every threshold we would ever configure


@dataclass(frozen=True)
class RuleMatch:
    intent_ids: list[str]  # distinct intents detected, in order of appearance
    confidence: float
    # Every hit in reading order, consecutive repeats merged ("سلام سلام" -> one GREETING).
    sequence: list[str] = field(default_factory=list)
    matched_phrases: list[str] = field(default_factory=list)
    caution: str | None = None  # "negation" | "question" when confidence was capped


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
        sequence: list[str] = []
        for _, intent_id, _ in hits:
            if intent_id not in intent_ids:
                intent_ids.append(intent_id)
            if not sequence or sequence[-1] != intent_id:
                sequence.append(intent_id)
        coverage = sum(claimed) / len(tokens)
        confidence = round(0.5 + 0.5 * coverage, 3)
        unclaimed = {t for t, c in zip(tokens, claimed) if not c}
        caution = None
        if unclaimed & NEGATORS:
            caution = "negation"
        elif any(m in text.original for m in QUESTION_MARKS) or set(tokens) & QUESTION_WORDS:
            caution = "question"
        if caution:
            confidence = min(confidence, CAUTION_CAP)
        return RuleMatch(
            intent_ids=intent_ids,
            confidence=confidence,
            caution=caution,
            matched_phrases=[h[2] for h in hits],
            sequence=sequence,
        )
