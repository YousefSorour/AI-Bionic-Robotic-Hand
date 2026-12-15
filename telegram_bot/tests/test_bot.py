from telegram_bot import replies
from telegram_bot.bot import build_application
from telegram_bot.config import BotSettings


def test_completed_reply_flags_unverified_and_simulated():
    text = replies.render_message_result({
        "interpretation": {"intent_label_ar": "السلام عليكم / تحية"},
        "execution": {"status": "completed", "gesture_name_ar": "يد مفتوحة",
                      "gesture_verified": False, "simulated": True},
    })
    assert text.startswith("✅ تم تنفيذ إشارة: السلام عليكم")
    assert "تجريبية" in text and "المحاكاة" in text


def test_unsupported_reply_uses_backend_reason():
    text = replies.render_message_result({
        "interpretation": {"reason_ar": "سبب محدد"}, "execution": {"status": "not_executed"},
    })
    assert text == "❌ سبب محدد"


def test_every_failure_status_has_a_message():
    for status in ["busy", "device_offline", "estop_active", "not_calibrated", "blocked", "rejected", "failed", "timeout"]:
        assert "حالة غير متوقعة" not in replies.render_execution({"status": status}, None)


def test_allowed_ids_parsing():
    s = BotSettings(_env_file=None, telegram_bot_token="1:x", backend_api_key="k",
                    allowed_telegram_user_ids=" 123, 456 ,")
    assert s.allowed_ids == {123, 456}
    assert BotSettings(_env_file=None, telegram_bot_token="1:x", backend_api_key="k").allowed_ids == frozenset()


def test_application_builds_with_handlers():
    s = BotSettings(_env_file=None, telegram_bot_token="123456:TEST", backend_api_key="k")
    app = build_application(s)
    assert len(app.handlers[0]) == 7
    # Edited messages must not be handled (they reuse message_id -> request_id).
    from telegram.ext import filters
    for h in app.handlers[0]:
        assert 'UpdateType.MESSAGE' in repr(h.filters) or h.filters is filters.UpdateType.MESSAGE


def test_sequence_reply_lists_every_meaning():
    text = replies.render_message_result({
        "interpretation": {"signs": [
            {"intent_id": "GREETING", "intent_label_ar": "تحية", "gesture_id": "OPEN_HAND"},
            {"intent_id": "THANKS", "intent_label_ar": "شكراً", "gesture_id": None, "reason_ar": "تحتاج حركة"},
            {"intent_id": "APPROVAL", "intent_label_ar": "تمام", "gesture_id": "THUMB_UP"},
        ]},
        "execution": {"status": "completed"},
        "steps": [
            {"status": "completed", "gesture_id": "OPEN_HAND", "gesture_name_ar": "يد مفتوحة", "simulated": True},
            {"status": "completed", "gesture_id": "THUMB_UP", "gesture_name_ar": "الإبهام لأعلى", "simulated": True},
        ],
    })
    lines = text.splitlines()
    assert lines[0].startswith("✅")
    assert lines[1].startswith("1. ✅ تحية") and lines[2].startswith("2. ⏭️ شكراً")
    assert lines[3].startswith("3. ✅ تمام")
    assert "المحاكاة" in text


def test_sequence_reply_marks_failure_and_unreached():
    text = replies.render_message_result({
        "interpretation": {"signs": [
            {"intent_id": "NUMBER_ONE", "intent_label_ar": "واحد", "gesture_id": "POINT_INDEX"},
            {"intent_id": "NUMBER_TWO", "intent_label_ar": "اتنين", "gesture_id": "TWO_FINGERS"},
            {"intent_id": "NUMBER_THREE", "intent_label_ar": "تلاته", "gesture_id": "THREE_FINGERS"},
        ]},
        "execution": {"status": "estop_active"},
        "steps": [{"status": "completed", "gesture_id": "POINT_INDEX"}, {"status": "estop_active"}],
    })
    assert "جزئياً" in text and "2. ❌" in text and "3. ⏸️" in text
