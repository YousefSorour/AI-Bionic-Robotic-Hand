"""Stage 4 - Gesture Engine (deterministic).

* Loads and cross-validates the gesture library at startup.
* Converts a gesture_id into a DeviceCommand (flexion-percent keyframes).
* Validates every command against the motion safety limits - the same rules the
  ESP32 firmware enforces (defence in depth: either side alone must be safe).

Nothing here is probabilistic. The AI layer can only hand us an ID that exists in
the library; it can never supply positions or timings.
"""

from __future__ import annotations

import json
import logging
import uuid
from dataclasses import dataclass
from pathlib import Path

from app.config import Settings
from app.schemas.device import DeviceCommand, Frame
from app.schemas.gesture import Gesture, GestureLibraryFile, Intent

log = logging.getLogger(__name__)

# Fixed namespace so the same request_id always yields the same command_id.
_COMMAND_NAMESPACE = uuid.UUID("6f1c7a52-3b0e-4c55-9d7e-0b5c2a9e41d3")


class GestureLibraryError(ValueError):
    """The gesture library file is inconsistent. Raised at startup."""


class CommandValidationError(ValueError):
    """A motion command violates a safety limit."""


@dataclass(frozen=True)
class MotionLimits:
    actuator_count: int
    max_frames: int
    min_move_ms: int
    max_move_ms: int
    max_hold_ms: int
    max_total_ms: int
    min_ms_per_full_travel: int
    return_to_rest_ms: int

    @classmethod
    def from_settings(cls, s: Settings) -> MotionLimits:
        return cls(
            actuator_count=s.actuator_count,
            max_frames=s.max_frames,
            min_move_ms=s.min_move_ms,
            max_move_ms=s.max_move_ms,
            max_hold_ms=s.max_hold_ms,
            max_total_ms=s.max_total_ms,
            min_ms_per_full_travel=s.min_ms_per_full_travel,
            return_to_rest_ms=s.return_to_rest_ms,
        )


def validate_frames(frames: list[Frame], start_pose: list[int], limits: MotionLimits) -> None:
    """Raise CommandValidationError if the frames are unsafe. Mirrors firmware rules."""
    if not 1 <= len(frames) <= limits.max_frames:
        raise CommandValidationError(f"frame count {len(frames)} not in 1..{limits.max_frames}")
    total = 0
    previous = list(start_pose)
    for i, f in enumerate(frames):
        if len(f.p) != limits.actuator_count:
            raise CommandValidationError(f"frame {i}: expected {limits.actuator_count} positions, got {len(f.p)}")
        for a, value in enumerate(f.p):
            if not 0 <= value <= 100:
                raise CommandValidationError(f"frame {i}: actuator {a} position {value} not in 0..100")
        if not limits.min_move_ms <= f.move_ms <= limits.max_move_ms:
            raise CommandValidationError(
                f"frame {i}: move_ms {f.move_ms} not in {limits.min_move_ms}..{limits.max_move_ms}"
            )
        if not 0 <= f.hold_ms <= limits.max_hold_ms:
            raise CommandValidationError(f"frame {i}: hold_ms {f.hold_ms} not in 0..{limits.max_hold_ms}")
        travel = max(abs(a - b) for a, b in zip(f.p, previous))
        # Speed limit: travel% * ms_per_full_travel / 100 <= move_ms (integer-safe form).
        if travel * limits.min_ms_per_full_travel > f.move_ms * 100:
            raise CommandValidationError(
                f"frame {i}: moving {travel}% in {f.move_ms} ms exceeds the speed limit "
                f"(100% needs >= {limits.min_ms_per_full_travel} ms)"
            )
        total += f.move_ms + f.hold_ms
        previous = f.p
    if total > limits.max_total_ms:
        raise CommandValidationError(f"total duration {total} ms exceeds {limits.max_total_ms} ms")


class GestureEngine:
    def __init__(self, library: GestureLibraryFile, limits: MotionLimits) -> None:
        self.library = library
        self.limits = limits
        self.actuator_keys = [a.key for a in library.actuators]
        self.gestures: dict[str, Gesture] = {g.gesture_id: g for g in library.gestures}
        self.intents: dict[str, Intent] = {i.intent_id: i for i in library.intents}
        self._check_consistency()

    # ------------------------------------------------------------------ loading
    @classmethod
    def from_file(cls, path: Path, limits: MotionLimits) -> GestureEngine:
        try:
            raw = json.loads(Path(path).read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise GestureLibraryError(f"cannot read gesture library {path}: {exc}") from exc
        try:
            library = GestureLibraryFile.model_validate(raw)
        except ValueError as exc:
            raise GestureLibraryError(f"gesture library {path} is invalid: {exc}") from exc
        return cls(library, limits)

    def _check_consistency(self) -> None:
        lib = self.library
        if len(self.actuator_keys) != self.limits.actuator_count:
            raise GestureLibraryError(
                f"library defines {len(self.actuator_keys)} actuators, hardware config expects "
                f"{self.limits.actuator_count}"
            )
        if len(self.gestures) != len(lib.gestures):
            raise GestureLibraryError("duplicate gesture_id in library")
        if len(self.intents) != len(lib.intents):
            raise GestureLibraryError("duplicate intent_id in library")
        self._pose_to_list(lib.rest_pose, "rest_pose")
        for g in lib.gestures:
            try:
                validate_frames(self.build_frames(g), self.rest_list, self.limits)
            except (GestureLibraryError, CommandValidationError) as exc:
                raise GestureLibraryError(f"gesture {g.gesture_id}: {exc}") from exc
        for intent in lib.intents:
            if intent.gesture_id is not None and intent.gesture_id not in self.gestures:
                raise GestureLibraryError(
                    f"intent {intent.intent_id} references unknown gesture {intent.gesture_id}"
                )

    def _pose_to_list(self, pose: dict[str, int], where: str) -> list[int]:
        if set(pose) != set(self.actuator_keys):
            raise GestureLibraryError(f"{where}: pose keys {sorted(pose)} != actuators {self.actuator_keys}")
        values = [pose[k] for k in self.actuator_keys]
        for k, v in zip(self.actuator_keys, values):
            if not 0 <= v <= 100:
                raise GestureLibraryError(f"{where}: {k}={v} not in 0..100")
        return values

    # ------------------------------------------------------------------ queries
    @property
    def rest_list(self) -> list[int]:
        return [self.library.rest_pose[k] for k in self.actuator_keys]

    def get_gesture(self, gesture_id: str) -> Gesture | None:
        return self.gestures.get(gesture_id)

    def get_intent(self, intent_id: str) -> Intent | None:
        return self.intents.get(intent_id)

    def build_frames(self, gesture: Gesture) -> list[Frame]:
        return [
            Frame(
                p=self._pose_to_list(kf.pose, f"{gesture.gesture_id} keyframe {i}"),
                move_ms=kf.move_ms,
                hold_ms=kf.hold_ms,
            )
            for i, kf in enumerate(gesture.keyframes)
        ]

    # ----------------------------------------------------------------- commands
    @staticmethod
    def command_id_for(request_id: str, gesture_id: str) -> str:
        """Deterministic, so a retried request reuses the same ID (device-side dedup).
        The gesture is part of the hash: reusing a request_id for a different gesture
        must not be mistaken for a duplicate of the first one."""
        return uuid.uuid5(_COMMAND_NAMESPACE, f"{request_id}|{gesture_id}").hex[:32]

    def build_command(self, gesture_id: str, request_id: str) -> DeviceCommand:
        gesture = self.gestures.get(gesture_id)
        if gesture is None:
            raise CommandValidationError(f"unknown gesture {gesture_id}")
        frames = self.build_frames(gesture)
        validate_frames(frames, self.rest_list, self.limits)
        command = DeviceCommand(
            command_id=self.command_id_for(request_id, gesture_id),
            gesture_id=gesture_id,
            frames=frames,
            return_to_rest=True,
        )
        log.debug("built command %s for gesture %s", command.command_id, gesture_id)
        return command
