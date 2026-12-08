"""Pydantic models for the gesture library file (gesture_library/gestures.json).

Loading the library through these models means a typo in the JSON fails loudly at
startup instead of producing a bad motor command later.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ID_PATTERN = r"^[A-Z][A-Z0-9_]{1,31}$"


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Actuator(Strict):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]{0,15}$")
    description: str


class LinguisticValidation(Strict):
    status: Literal["unverified", "verified", "rejected"]
    source: str | None = None
    verified_by: str | None = None


class MechanicalValidation(Strict):
    status: Literal["untested", "tested", "calibrated", "failed"]
    notes: str | None = None


class Keyframe(Strict):
    # actuator key -> flexion percent (0 = open, 100 = closed)
    pose: dict[str, int]
    move_ms: int = Field(ge=0)
    hold_ms: int = Field(ge=0)


class Gesture(Strict):
    gesture_id: str = Field(pattern=ID_PATTERN)
    name_ar: str
    name_en: str
    handshape: str
    description: str
    linguistic_validation: LinguisticValidation
    mechanical_validation: MechanicalValidation
    keyframes: list[Keyframe] = Field(min_length=1)

    @property
    def is_linguistically_verified(self) -> bool:
        return self.linguistic_validation.status == "verified"


class IntentPhrases(Strict):
    ar: list[str] = Field(default_factory=list)
    en: list[str] = Field(default_factory=list)


class Intent(Strict):
    intent_id: str = Field(pattern=ID_PATTERN)
    label_ar: str
    label_en: str
    description: str
    phrases: IntentPhrases
    # None = recognised meaning that this hand deliberately cannot perform.
    gesture_id: str | None
    unsupported_reason_ar: str | None = None
    translation_note: str | None = None

    @model_validator(mode="after")
    def _reason_required_when_unsupported(self) -> Intent:
        if self.gesture_id is None and not self.unsupported_reason_ar:
            raise ValueError(f"intent {self.intent_id}: gesture_id is null, so unsupported_reason_ar is required")
        return self


class GestureLibraryFile(Strict):
    schema_version: Literal[1]
    target_sign_language: str
    notice: str
    actuators: list[Actuator] = Field(min_length=1)
    rest_pose: dict[str, int]
    gestures: list[Gesture]
    intents: list[Intent]
