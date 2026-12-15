"""Public API schemas: interpretation results and message-processing results."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field

MAX_TEXT_LENGTH = 500


class InterpretationStatus(str, Enum):
    SUCCESS = "success"  # at least one recognised meaning can be signed
    UNSUPPORTED = "unsupported"  # no meaning recognised, or none of them is performable
    AMBIGUOUS = "ambiguous"  # too many signs for one message (see max_signs_per_message)


class SignStep(BaseModel):
    """One meaning found in the message, in signing order."""

    intent_id: str
    intent_label_ar: str
    gesture_id: str | None  # None -> recognised but this hand cannot perform it
    reason_ar: str | None = None  # why it is skipped (when gesture_id is None)


class Interpretation(BaseModel):
    """Output of the AI layer. Contains IDs only - never motor values."""

    status: InterpretationStatus
    original_text: str
    normalized_text: str
    language: str  # "ar" | "en" | "unknown"
    intent_id: str | None = None
    intent_label_ar: str | None = None
    normalized_meaning: str | None = None
    target_language: str
    gesture_id: str | None = None
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)
    method: str  # "rules" | "llm" | "none"
    reason: str | None = None
    reason_ar: str | None = None
    detected_intents: list[str] = Field(default_factory=list)
    # The full sign sequence. intent_id / gesture_id above mirror the FIRST
    # performable sign, for simple single-sign clients.
    signs: list[SignStep] = Field(default_factory=list)


class InterpretRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT_LENGTH)


class MessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT_LENGTH)
    # Idempotency key. The Telegram bot uses "tg-<chat_id>-<message_id>" so a
    # re-delivered update can never move the hand twice.
    request_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_.:-]+$")
    sender_id: str | None = Field(default=None, max_length=64)


class ExecutionStatus(str, Enum):
    COMPLETED = "completed"
    NOT_EXECUTED = "not_executed"  # nothing to run (unsupported meaning)
    BLOCKED = "blocked"  # policy refused (e.g. unvalidated gesture in strict mode)
    BUSY = "busy"  # another gesture is running
    DEVICE_OFFLINE = "device_offline"
    ESTOP_ACTIVE = "estop_active"
    NOT_CALIBRATED = "not_calibrated"  # firmware refuses gestures until calibrated
    REJECTED = "rejected"  # device refused the command
    FAILED = "failed"  # device reported failure / abort
    TIMEOUT = "timeout"  # no completion in time; backend sent e-stop


class ExecutionResult(BaseModel):
    status: ExecutionStatus
    command_id: str | None = None
    gesture_id: str | None = None
    gesture_name_ar: str | None = None
    gesture_verified: bool = False
    simulated: bool = False
    duration_ms: int | None = None
    detail: str | None = None


class MessageResult(BaseModel):
    request_id: str
    interpretation: Interpretation | None
    execution: ExecutionResult  # overall: completed only if every performable sign completed
    steps: list[ExecutionResult] = Field(default_factory=list)  # one per executed sign
