"""Turns backend results into Arabic Telegram replies. Pure functions -> easy to test."""

from __future__ import annotations

RECEIVED = "⏳ تم استلام رسالتك، جاري الفهم والتنفيذ..."
UNAUTHORIZED = (
    "🔒 غير مسموح لك بالتحكم في اليد.\n"
    "رقم المستخدم الخاص بك: {user_id}\n"
    "اطلب من مسؤول المشروع إضافته إلى ALLOWED_TELEGRAM_USER_IDS."
)
BACKEND_DOWN = "⚠️ الخادم (Backend) غير متاح حالياً. حاول لاحقاً."
TOO_LONG = "⚠️ الرسالة طويلة جداً. الحد الأقصى {limit} حرف."
NOT_TEXT = "⚠️ أرسل رسالة نصية فقط."

HELP = (
    "🤖 يد روبوتية تترجم النص إلى إشارات.\n\n"
    "أرسل عبارة مثل: السلام عليكم، تمام، بحبك، اتنين\n"
    "ويمكن إرسال جملة فيها أكثر من معنى، مثل: السلام عليكم، تمام\n\n"
    "الأوامر:\n"
    "/gestures – قائمة الإشارات المتاحة\n"
    "/status – حالة اليد\n"
    "/do GESTURE_ID – تنفيذ إشارة مباشرة (للاختبار)\n"
    "/stop – إيقاف طارئ 🛑\n"
    "/reset – إلغاء الإيقاف الطارئ بعد التأكد من سلامة اليد\n\n"
    "⚠️ مكتبة الإشارات تجريبية ولم يتم التحقق منها بعد من مترجم لغة إشارة."
)

_EXECUTION = {
    "busy": "✋ اليد تنفذ إشارة أخرى الآن. حاول بعد لحظات.",
    "device_offline": "📡 اليد غير متصلة حالياً (ESP32 غير متاح). تأكد من الكهرباء والواي فاي.",
    "estop_active": "🛑 الإيقاف الطارئ مفعّل. بعد التأكد من سلامة اليد استخدم /reset.",
    "not_calibrated": "🔧 اليد لم تتم معايرتها بعد، لذلك يرفض المتحكم تنفيذ الحركات. راجع خطوات المعايرة في docs/TESTING.md.",
    "blocked": "🔒 هذه الإشارة لم يتم التحقق منها لغوياً بعد، والتنفيذ مسموح فقط للإشارات الموثقة.",
    "rejected": "⚠️ رفض النظام أمر الحركة لأسباب أمان. تم تسجيل الخطأ.",
    "failed": "⚠️ لم تكتمل الحركة (أبلغت اليد عن فشل أو إيقاف).",
    "timeout": "⚠️ لم تؤكد اليد انتهاء الحركة في الوقت المتوقع، فتم إرسال إيقاف طارئ احتياطياً.",
}


def _notes(execution: dict) -> list[str]:
    notes = []
    if not execution.get("gesture_verified", False):
        notes.append("⚠️ إشارة تجريبية: لم يتم التحقق منها بعد من مترجم لغة إشارة.")
    if execution.get("simulated"):
        notes.append("🧪 وضع المحاكاة: لم تتحرك يد حقيقية.")
    return notes


def render_execution(execution: dict, label: str | None) -> str:
    status = execution.get("status")
    name = execution.get("gesture_name_ar") or execution.get("gesture_id") or ""
    if status == "completed":
        title = f"✅ تم تنفيذ إشارة: {label}" if label else f"✅ تم تنفيذ الإشارة: {name}"
        lines = [title, f"شكل اليد: {name}", *_notes(execution)]
        return "\n".join(lines)
    return _EXECUTION.get(status, f"⚠️ حالة غير متوقعة: {status}")


def render_message_result(result: dict) -> str:
    interpretation = result.get("interpretation") or {}
    execution = result.get("execution") or {}
    signs = interpretation.get("signs") or []
    if execution.get("status") == "not_executed":
        reason = interpretation.get("reason_ar") or "عذراً، هذه العبارة غير متاحة حالياً في مكتبة الإشارات."
        return f"❌ {reason}"
    if len(signs) <= 1:
        return render_execution(execution, interpretation.get("intent_label_ar"))
    return render_sequence(signs, result.get("steps") or [], execution)


def render_sequence(signs: list[dict], steps: list[dict], overall: dict) -> str:
    """One line per meaning: executed, skipped (not performable) or not reached."""
    ok = overall.get("status") == "completed"
    lines = ["✅ تم تنفيذ الجملة:" if ok else "⚠️ تم تنفيذ الجملة جزئياً:"]
    remaining = iter(steps)
    stopped = False
    for i, sign in enumerate(signs, 1):
        label = sign.get("intent_label_ar") or sign.get("intent_id")
        if not sign.get("gesture_id"):
            lines.append(f"{i}. ⏭️ {label} – تم التخطي: {sign.get('reason_ar') or 'غير متاحة'}")
            continue
        step = None if stopped else next(remaining, None)
        if step is None:
            lines.append(f"{i}. ⏸️ {label} – لم تُنفذ")
        elif step.get("status") == "completed":
            lines.append(f"{i}. ✅ {label} ({step.get('gesture_name_ar') or step.get('gesture_id')})")
        else:
            stopped = True
            lines.append(f"{i}. ❌ {label} – {_EXECUTION.get(step.get('status'), step.get('status'))}")
    if steps:
        lines += _notes({
            "gesture_verified": all(s.get("gesture_verified") for s in steps),
            "simulated": any(s.get("simulated") for s in steps),
        })
    return "\n".join(lines)


def render_gesture_list(data: dict) -> str:
    lines = ["📚 الإشارات في المكتبة (كلها تجريبية حالياً):", ""]
    for g in data.get("gestures", []):
        mark = "✔️" if g.get("linguistic_validation") == "verified" else "🧪"
        lines.append(f"{mark} {g['gesture_id']} – {g['name_ar']}")
    lines += ["", "المعاني المدعومة:"]
    for i in data.get("intents", []):
        suffix = "" if i.get("gesture_id") else " (غير قابلة للتنفيذ حالياً)"
        lines.append(f"• {i['label_ar']}{suffix}")
    return "\n".join(lines)


def render_device(health: dict) -> str:
    state = {"idle": "جاهزة ✅", "executing": "تنفذ حركة ⏳", "estop": "إيقاف طارئ 🛑", "error": "خطأ ⚠️"}
    lines = [
        f"🤖 الجهاز: {health.get('device')}",
        f"الحالة: {state.get(health.get('state'), health.get('state'))}",
        f"البرنامج: {health.get('firmware')}",
    ]
    if health.get("wifi_rssi") is not None:
        lines.append(f"قوة الواي فاي: {health['wifi_rssi']} dBm")
    if health.get("simulated"):
        lines.append("🧪 وضع المحاكاة")
    return "\n".join(lines)
