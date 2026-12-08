"""Telegram interface for the bionic hand (python-telegram-bot v22, long polling).

Run from the repo root:  python -m telegram_bot.bot

The bot only relays text to the backend and renders replies. Access is restricted
to ALLOWED_TELEGRAM_USER_IDS because messages physically move hardware.
"""

from __future__ import annotations

import logging
import re

from telegram import Update
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters

from telegram_bot import replies
from telegram_bot.backend_client import BackendClient, BackendError
from telegram_bot.config import BotSettings, get_bot_settings

log = logging.getLogger("telegram_bot")
MAX_TEXT = 500
GESTURE_ID_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,31}$")


def _backend(context: ContextTypes.DEFAULT_TYPE) -> BackendClient:
    return context.application.bot_data["backend"]


async def _authorized(update: Update, context: ContextTypes.DEFAULT_TYPE) -> bool:
    user = update.effective_user
    settings: BotSettings = context.application.bot_data["settings"]
    if user is not None and user.id in settings.allowed_ids:
        return True
    uid = user.id if user else "?"
    log.warning("unauthorized Telegram user %s", uid)
    if update.effective_message:
        await update.effective_message.reply_text(replies.UNAUTHORIZED.format(user_id=uid))
    return False


def _request_id(update: Update) -> str:
    # chat + message id is unique per message and stable across Telegram re-deliveries.
    return f"tg-{update.effective_chat.id}-{update.effective_message.message_id}"


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if await _authorized(update, context):
        await update.effective_message.reply_text(replies.HELP)


async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    message = update.effective_message
    text = (message.text or "").strip()
    if not text:
        await message.reply_text(replies.NOT_TEXT)
        return
    if len(text) > MAX_TEXT:
        await message.reply_text(replies.TOO_LONG.format(limit=MAX_TEXT))
        return

    status_msg = await message.reply_text(replies.RECEIVED)
    try:
        result = await _backend(context).process_message(
            text, _request_id(update), sender_id=str(update.effective_user.id)
        )
        reply = replies.render_message_result(result)
    except BackendError as exc:
        log.error("backend error: %s", exc)
        reply = replies.BACKEND_DOWN
    await status_msg.edit_text(reply)


async def do_gesture(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    if len(context.args) != 1 or not GESTURE_ID_RE.match(context.args[0].upper()):
        await update.effective_message.reply_text("الاستخدام: /do GESTURE_ID   (انظر /gestures)")
        return
    gesture_id = context.args[0].upper()
    status_msg = await update.effective_message.reply_text(replies.RECEIVED)
    try:
        result = await _backend(context).execute_gesture(gesture_id, _request_id(update))
        reply = replies.render_execution(result, None)
    except BackendError as exc:
        reply = "⚠️ إشارة غير معروفة." if "404" in str(exc) else replies.BACKEND_DOWN
    await status_msg.edit_text(reply)


async def gestures(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    try:
        await update.effective_message.reply_text(replies.render_gesture_list(await _backend(context).gestures()))
    except BackendError:
        await update.effective_message.reply_text(replies.BACKEND_DOWN)


async def status(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    try:
        await update.effective_message.reply_text(replies.render_device(await _backend(context).device()))
    except BackendError as exc:
        await update.effective_message.reply_text(f"📡 تعذر الوصول إلى اليد: {exc}")


async def stop(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    try:
        await _backend(context).stop()
        await update.effective_message.reply_text("🛑 تم تفعيل الإيقاف الطارئ. استخدم /reset بعد التأكد من سلامة اليد.")
    except BackendError as exc:
        await update.effective_message.reply_text(
            f"⚠️ فشل إرسال الإيقاف الطارئ: {exc}\nافصل كهرباء السيرفو يدوياً إذا لزم الأمر!"
        )


async def reset(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await _authorized(update, context):
        return
    try:
        await _backend(context).reset()
        await update.effective_message.reply_text("✅ تم إلغاء الإيقاف الطارئ. اليد جاهزة.")
    except BackendError as exc:
        await update.effective_message.reply_text(f"⚠️ تعذر إلغاء الإيقاف: {exc}")


async def _on_error(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    log.error("unhandled error", exc_info=context.error)


def build_application(settings: BotSettings) -> Application:
    backend = BackendClient(
        settings.backend_url, settings.backend_api_key.get_secret_value(), settings.backend_timeout_s
    )

    async def _shutdown(app: Application) -> None:
        await backend.aclose()

    app = (
        Application.builder()
        .token(settings.telegram_bot_token.get_secret_value())
        .post_shutdown(_shutdown)
        .build()
    )
    app.bot_data["settings"] = settings
    app.bot_data["backend"] = backend
    # Only NEW messages: an edited message keeps its message_id (same request_id), so
    # handling edits would return the old cached result for the new text.
    new = filters.UpdateType.MESSAGE
    app.add_handler(CommandHandler(["start", "help"], start, filters=new))
    app.add_handler(CommandHandler("do", do_gesture, filters=new))
    app.add_handler(CommandHandler("gestures", gestures, filters=new))
    app.add_handler(CommandHandler("status", status, filters=new))
    app.add_handler(CommandHandler("stop", stop, filters=new))
    app.add_handler(CommandHandler("reset", reset, filters=new))
    app.add_handler(MessageHandler(new & filters.TEXT & ~filters.COMMAND, on_text))
    app.add_error_handler(_on_error)
    return app


def main() -> None:
    settings = get_bot_settings()
    logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # httpx logs URLs, which contain the bot token
    if not settings.allowed_ids:
        log.warning("ALLOWED_TELEGRAM_USER_IDS is empty: every user will be refused (they will see their ID).")
    # drop_pending_updates: messages sent while the bot was down must not move the hand later.
    build_application(settings).run_polling(allowed_updates=Update.ALL_TYPES, drop_pending_updates=True)


if __name__ == "__main__":
    main()
