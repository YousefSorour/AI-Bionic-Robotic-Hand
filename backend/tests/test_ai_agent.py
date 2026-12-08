import json

import pytest

from app.schemas.api import InterpretationStatus as S
from app.services.ai_agent import AIAgent
from app.services.llm_classifier import LLMIntentClassifier
from app.services.sign_translator import SignTranslator
from tests.conftest import FakeMessagesAPI


def make_agent(engine, llm=None):
    return AIAgent(SignTranslator(engine), "ESL", confidence_threshold=0.75, llm=llm)


def make_llm(engine, payload, stop_reason="end_turn"):
    fake = FakeMessagesAPI(payload, stop_reason)
    return LLMIntentClassifier(list(engine.intents.values()), model="test-model", messages_api=fake), fake


# ------------------------------------------------------------- rules only
@pytest.mark.parametrize(
    "text, intent, gesture",
    [
        ("السلام عليكم", "GREETING", "OPEN_HAND"),
        ("السَّلامُ عَلَيْكُمْ", "GREETING", "OPEN_HAND"),
        ("Hello!", "GREETING", "OPEN_HAND"),
        ("تمام", "APPROVAL", "THUMB_UP"),
        ("واحد", "NUMBER_ONE", "POINT_INDEX"),
        ("١", "NUMBER_ONE", "POINT_INDEX"),
        ("أربعة", "NUMBER_FOUR", "FOUR_FINGERS"),
    ],
)
async def test_rules_success(engine, text, intent, gesture):
    r = await make_agent(engine).interpret(text)
    assert r.status is S.SUCCESS
    assert (r.intent_id, r.gesture_id, r.method) == (intent, gesture, "rules")
    assert r.confidence == 1.0


async def test_salaam_does_not_trigger_no(engine):
    # "لا" (no) is a substring of "السلام"; whole-token matching must ignore it.
    r = await make_agent(engine).interpret("السلام")
    assert r.intent_id == "GREETING"
    assert r.detected_intents == ["GREETING"]


async def test_recognised_but_not_performable(engine):
    r = await make_agent(engine).interpret("شكراً")
    assert r.status is S.UNSUPPORTED
    assert r.intent_id == "THANKS"
    assert r.gesture_id is None
    assert r.reason == "intent_not_performable"
    assert r.reason_ar  # user gets an explanation in Arabic


async def test_multiple_intents_are_ambiguous(engine):
    r = await make_agent(engine).interpret("السلام عليكم شكرا")
    assert r.status is S.AMBIGUOUS
    assert r.detected_intents == ["GREETING", "THANKS"]
    assert r.gesture_id is None


async def test_weak_keyword_match_is_not_executed_without_llm(engine):
    # "I'm not good" contains "good" - must NOT produce a thumbs-up.
    r = await make_agent(engine).interpret("انا مش كويس خالص النهارده")
    assert r.status is S.UNSUPPORTED
    assert r.reason == "low_confidence"
    assert r.gesture_id is None


async def test_unknown_text(engine):
    r = await make_agent(engine).interpret("ما هو الطقس اليوم في القاهرة")
    assert r.status is S.UNSUPPORTED
    assert r.reason == "no_matching_intent"


async def test_punctuation_only(engine):
    r = await make_agent(engine).interpret("؟؟!!")
    assert r.status is S.UNSUPPORTED
    assert r.reason == "empty_after_normalization"


# --------------------------------------------------------------- with LLM
def llm_json(intent_id, confidence=0.9):
    return json.dumps(
        {"intent_id": intent_id, "confidence": confidence, "normalized_meaning": "x", "reason": "y"}
    )


async def test_llm_not_called_when_rules_are_confident(engine):
    llm, fake = make_llm(engine, llm_json("APPROVAL"))
    r = await make_agent(engine, llm).interpret("السلام عليكم")
    assert r.intent_id == "GREETING" and fake.calls == []


async def test_llm_resolves_dialect(engine):
    llm, fake = make_llm(engine, llm_json("GREETING", 0.92))
    r = await make_agent(engine, llm).interpret("ازيك يا صاحبي عامل ايه")
    assert r.status is S.SUCCESS and r.method == "llm" and r.gesture_id == "OPEN_HAND"
    call = fake.calls[0]
    # Closed enum is sent to the API, user text is wrapped as data.
    enum = call["output_config"]["format"]["schema"]["properties"]["intent_id"]["enum"]
    assert "GREETING" in enum and "NONE" in enum
    assert call["messages"][0]["content"].startswith("<message>")


async def test_llm_low_confidence_rejected(engine):
    llm, _ = make_llm(engine, llm_json("GREETING", 0.5))
    r = await make_agent(engine, llm).interpret("something vague")
    assert r.status is S.UNSUPPORTED and r.reason == "low_confidence"


async def test_llm_none(engine):
    llm, _ = make_llm(engine, llm_json("NONE", 0.9))
    r = await make_agent(engine, llm).interpret("what's the weather")
    assert r.status is S.UNSUPPORTED and r.gesture_id is None


async def test_llm_multiple(engine):
    llm, _ = make_llm(engine, llm_json("MULTIPLE", 0.9))
    r = await make_agent(engine, llm).interpret("hey there and thanks a lot friend")
    assert r.status is S.AMBIGUOUS


@pytest.mark.parametrize(
    "payload, stop_reason",
    [
        (llm_json("MOVE_SERVO_TO_180"), "end_turn"),  # out-of-catalogue id
        ("not json", "end_turn"),
        (json.dumps({"intent_id": "GREETING"}), "end_turn"),  # missing fields
        (llm_json("GREETING", 7.0), "end_turn"),  # confidence out of range
        (None, "refusal"),
        (llm_json("GREETING"), "max_tokens"),
    ],
)
async def test_llm_bad_outputs_fail_closed(engine, payload, stop_reason):
    llm, _ = make_llm(engine, payload, stop_reason)
    r = await make_agent(engine, llm).interpret("random words here")
    assert r.status is S.UNSUPPORTED
    assert r.gesture_id is None
