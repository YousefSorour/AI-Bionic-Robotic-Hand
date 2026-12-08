"""Backend <-> ESP32 wire contract (protocol v1). See docs/COMMUNICATION_PROTOCOL.md."""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt

PROTOCOL_VERSION = 1


class Frame(BaseModel):
    """One keyframe: move to pose `p` over `move_ms`, then hold for `hold_ms`."""

    model_config = ConfigDict(extra="forbid")
    # Strict ints: like the firmware, reject 50.0 / true instead of coercing them.
    p: list[StrictInt]  # flexion percent per actuator, in library actuator order
    move_ms: StrictInt
    hold_ms: StrictInt


class DeviceCommand(BaseModel):
    model_config = ConfigDict(extra="forbid")
    command_id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["execute_gesture"] = "execute_gesture"
    gesture_id: str
    frames: list[Frame]
    # Firmware only relaxes servos at rest, so every gesture must end there.
    return_to_rest: Literal[True] = True

    def planned_duration_ms(self, return_to_rest_ms: int) -> int:
        total = sum(f.move_ms + f.hold_ms for f in self.frames)
        return total + (return_to_rest_ms if self.return_to_rest else 0)


class CommandState(str, Enum):
    ACCEPTED = "accepted"
    EXECUTING = "executing"
    COMPLETED = "completed"
    ABORTED = "aborted"  # stopped by e-stop / watchdog
    FAILED = "failed"
    UNKNOWN = "unknown"  # device has no record (e.g. it rebooted)

    @property
    def is_terminal(self) -> bool:
        return self in {CommandState.COMPLETED, CommandState.ABORTED, CommandState.FAILED, CommandState.UNKNOWN}


class DeviceState(str, Enum):
    IDLE = "idle"
    EXECUTING = "executing"
    ESTOP = "estop"
    ERROR = "error"


class DeviceHealth(BaseModel):
    model_config = ConfigDict(extra="ignore")
    device: str
    firmware: str
    protocol: int
    state: DeviceState
    uptime_ms: int
    actuators: int
    current_command_id: str | None = None
    wifi_rssi: int | None = None
    calibrated: bool = False  # fail closed: firmware reports true only when HAND_CALIBRATED=1
    simulated: bool = False


class CommandStatus(BaseModel):
    model_config = ConfigDict(extra="ignore")
    command_id: str
    status: CommandState
    error: str | None = None
    duplicate: bool = False
