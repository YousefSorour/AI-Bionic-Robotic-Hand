"""The AI Agent: a small, linear pipeline - not a multi-agent system.

    text -> [1 Text Interpreter] -> [2 Intent Extractor: rules, then optional LLM]
         -> [3 Sign Translator] -> Interpretation (a sequence of IDs, no motor values)

A message can express several meanings ("السلام عليكم، تمام") and becomes an ordered
sequence of signs. The probabilistic part (LLM) only decides *what the user means*;
which movement represents each meaning is decided deterministically by the library.
"""

from __future__ import annotations

import logging

from app.schemas.api import Interpretation, InterpretationStatus, SignStep
from app.services.intent_extractor import RuleIntentMatcher
from app.services.llm_classifier import LLMIntentClassifier
from app.services.sign_translator import SignTranslator
from app.services.text_interpreter import interpret_text

log = logging.getLogger(__name__)

REASON_NO_MATCH_AR = "عذراً، هذه العبارة غير متاحة حالياً في مكتبة الإشارات."
REASON_LOW_CONF_AR = "لم أتمكن من فهم المعنى بثقة كافية، لذلك لن أحرك اليد. جرّب عبارة أقصر وأوضح."
REASON_TOO_MANY_AR = "الرسالة تحتوي على عدد كبير من المعاني ({n}). الحد الأقصى {max} إشارات في الرسالة الواحدة."
REASON_EMPTY_AR = "الرسالة لا تحتوي على كلمات يمكن فهمها."
REASON_CAUTION_AR = {
    "negation": "الرسالة فيها نفي (مثل: مش، لا)، وتمثيلها بإشارة ثابتة قد يعكس المعنى، لذلك لن أحرك اليد.",
    "question": "الرسالة سؤال، وتمثيلها بإشارة ثابتة قد يغير المعنى، لذلك لن أحرك اليد.",
}
REASON_LLM_DOWN_AR = "خدمة الذكاء الاصطناعي غير متاحة الآن، ولم أفهم العبارة من القاموس المحلي. جرّب عبارة أبسط."


class AIAgent:
    def __init__(
        self,
        translator: SignTranslator,
        target_language: str,
        confidence_threshold: float,
        llm: LLMIntentClassifier | None = None,
        max_signs: int = 4,
    ) -> None:
        self.translator = translator
        self.rules = RuleIntentMatcher(list(translator.engine.intents.values()))
        self.llm = llm
        self.target_language = target_language
        self.threshold = confidence_threshold
        self.max_signs = max_signs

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
        if rule and rule.confidence >= self.threshold:
            return self._from_sequence(rule.sequence, rule.confidence, "rules", None, base)

        # --- Tier 2: LLM (only if enabled and rules were not confident) ---------
        if self.llm is not None:
            result = await self.llm.classify(text)
            if result.intent_ids and result.confidence >= self.threshold:
                return self._from_sequence(
                    result.intent_ids, result.confidence, "llm", result.normalized_meaning, base
                )
            log.info("LLM gave no confident sequence (%s, %.2f)", result.reason, result.confidence)
            if result.error:
                reason, reason_ar = result.reason, REASON_LLM_DOWN_AR
            elif result.intent_ids:
                reason, reason_ar = "low_confidence", REASON_LOW_CONF_AR
            else:
                reason, reason_ar = "no_matching_intent", REASON_NO_MATCH_AR
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method="llm", confidence=result.confidence,
                normalized_meaning=result.normalized_meaning, reason=reason, reason_ar=reason_ar,
                detected_intents=result.intent_ids, **base,
            )

        # --- No LLM: a weak rule match is rejected rather than guessed ----------
        if rule:
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, method="rules", confidence=rule.confidence,
                reason=rule.caution or "low_confidence",
                reason_ar=REASON_CAUTION_AR.get(rule.caution or "", REASON_LOW_CONF_AR),
                detected_intents=rule.intent_ids, **base,
            )
        return Interpretation(
            status=InterpretationStatus.UNSUPPORTED, method="rules",
            reason="no_matching_intent", reason_ar=REASON_NO_MATCH_AR, **base,
        )

    def _from_sequence(
        self, intent_ids: list[str], confidence: float, method: str, meaning: str | None, base: dict
    ) -> Interpretation:
        common = dict(confidence=confidence, method=method, detected_intents=list(dict.fromkeys(intent_ids)), **base)
        if len(intent_ids) > self.max_signs:
            return Interpretation(
                status=InterpretationStatus.AMBIGUOUS, reason="too_many_signs",
                reason_ar=REASON_TOO_MANY_AR.format(n=len(intent_ids), max=self.max_signs),
                normalized_meaning=meaning, **common,
            )

        signs: list[SignStep] = []
        for intent_id in intent_ids:
            translation = self.translator.translate(intent_id)
            if translation is None:  # cannot happen with a consistent library; fail closed
                return Interpretation(
                    status=InterpretationStatus.UNSUPPORTED, reason="unknown_intent",
                    reason_ar=REASON_NO_MATCH_AR, **common,
                )
            signs.append(SignStep(
                intent_id=intent_id,
                intent_label_ar=translation.intent.label_ar,
                gesture_id=translation.gesture.gesture_id if translation.gesture else None,
                reason_ar=translation.unsupported_reason_ar,
            ))

        if meaning is None:
            meaning = " + ".join(self.translator.engine.intents[s.intent_id].label_en for s in signs)
        first = next((s for s in signs if s.gesture_id), None)
        if first is None:
            only = signs[0] if len(signs) == 1 else None
            return Interpretation(
                status=InterpretationStatus.UNSUPPORTED, reason="intent_not_performable",
                reason_ar=only.reason_ar if only else "لا يمكن تنفيذ أي من المعاني في هذه الرسالة بهذه اليد.",
                intent_id=only.intent_id if only else None,
                intent_label_ar=only.intent_label_ar if only else None,
                normalized_meaning=meaning, signs=signs, **common,
            )
        return Interpretation(
            status=InterpretationStatus.SUCCESS, intent_id=first.intent_id,
            intent_label_ar=first.intent_label_ar, gesture_id=first.gesture_id,
            normalized_meaning=meaning, signs=signs, **common,
        )
