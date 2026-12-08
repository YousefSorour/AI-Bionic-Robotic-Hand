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
