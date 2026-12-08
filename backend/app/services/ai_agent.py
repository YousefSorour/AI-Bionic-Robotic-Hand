"""The AI Agent: a small, linear pipeline - not a multi-agent system.

    text -> [1 Text Interpreter] -> [2 Intent Extractor: rules, then optional LLM]
         -> [3 Sign Translator] -> Interpretation (IDs only, no motor values)

The probabilistic part (LLM) only decides *what the user means*. Which movement
represents that meaning is decided deterministically by the library.
"""

from __future__ import annotations

import logging

from app.schemas.api import Interpretation, InterpretationStatus
from app.services.intent_extractor import RuleIntentMatcher
from app.services.llm_classifier import LLMIntentClassifier
from app.services.sign_translator import SignTranslator
from app.services.text_interpreter import interpret_text

log = logging.getLogger(__name__)

REASON_NO_MATCH_AR = "عذراً، هذه العبارة غير متاحة حالياً في مكتبة الإشارات."
REASON_LOW_CONF_AR = "لم أتمكن من فهم المعنى بثقة كافية، لذلك لن أحرك اليد. جرّب عبارة أقصر وأوضح."
REASON_MULTIPLE_AR = "الرسالة تحتوي على أكثر من معنى. من فضلك أرسل عبارة واحدة في كل رسالة."
REASON_EMPTY_AR = "الرسالة لا تحتوي على كلمات يمكن فهمها."


class AIAgent:
    def __init__(
        self,
        translator: SignTranslator,
        target_language: str,
        confidence_threshold: float,
        llm: LLMIntentClassifier | None = None,
    ) -> None:
        self.translator = translator
        self.rules = RuleIntentMatcher(list(translator.engine.intents.values()))
        self.llm = llm
        self.target_language = target_language
        self.threshold = confidence_threshold

    async def interpret(self, text: str) -> Interpretation:
        nt = interpret_text(text)
        base = dict(
            original_text=text,
            normalized_text=nt.normalized,
            language=nt.language,
            target_language=self.target_language,
        )

        if not nt.tokens:
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method="none",
                reason="empty_after_normalization", reason_ar=REASON_EMPTY_AR, **base,
            )

        # --- Tier 1: deterministic phrase rules ---------------------------------
        rule = self.rules.match(nt)
        if rule and len(rule.intent_ids) > 1:
            return Interpretation(
                status=InterpretationStatus.AMBIGUOUS, method="rules", confidence=rule.confidence,
                reason="multiple_intents", reason_ar=REASON_MULTIPLE_AR,
                detected_intents=rule.intent_ids, **base,
            )
        if rule and rule.confidence >= self.threshold:
            return self._from_intent(rule.intent_ids[0], rule.confidence, "rules", None, base)

        # --- Tier 2: LLM (only if enabled and rules were not confident) ---------
        if self.llm is not None:
            result = await self.llm.classify(text)
            if result.multiple:
                return Interpretation(
                    status=InterpretationStatus.AMBIGUOUS, method="llm", confidence=result.confidence,
                    normalized_meaning=result.normalized_meaning, reason="multiple_intents",
                    reason_ar=REASON_MULTIPLE_AR, **base,
                )
            if result.intent_id and result.confidence >= self.threshold:
                return self._from_intent(
                    result.intent_id, result.confidence, "llm", result.normalized_meaning, base
                )
            log.info("LLM gave no confident intent (%s, %.2f)", result.reason, result.confidence)
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method="llm", confidence=result.confidence,
                normalized_meaning=result.normalized_meaning,
                reason=result.reason if result.intent_id is None else "low_confidence",
                reason_ar=REASON_NO_MATCH_AR if result.intent_id is None else REASON_LOW_CONF_AR,
                **base,
            )

        # --- No LLM: a weak rule match is rejected rather than guessed ----------
        if rule:
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method="rules", confidence=rule.confidence,
                reason="low_confidence", reason_ar=REASON_LOW_CONF_AR,
                detected_intents=rule.intent_ids, **base,
            )
        return Interpretation(
            status=InterpretationStatus.UNSUPPORTED, method="rules",
            reason="no_matching_intent", reason_ar=REASON_NO_MATCH_AR, **base,
        )

    def _from_intent(
        self, intent_id: str, confidence: float, method: str, meaning: str | None, base: dict
    ) -> Interpretation:
        translation = self.translator.translate(intent_id)
        if translation is None:  # cannot happen with a consistent library; fail closed
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method=method, confidence=confidence,
                reason="unknown_intent", reason_ar=REASON_NO_MATCH_AR, **base,
            )
        intent = translation.intent
        common = dict(
            intent_id=intent.intent_id, intent_label_ar=intent.label_ar,
            normalized_meaning=meaning or intent.label_en, confidence=confidence, method=method,
            detected_intents=[intent.intent_id], **base,
        )
        if translation.gesture is None:
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, reason="intent_not_performable",
                reason_ar=translation.unsupported_reason_ar, **common,
            )
        return Interpretation(
            status=InterpretationStatus.SUCCESS, gesture_id=translation.gesture.gesture_id, **common
        )
