"""In-process simulation of the ESP32 firmware's command state machine.

It applies the same validation, duplicate protection, busy handling and latching
e-stop as the firmware, so the backend can be developed and tested with no hardware.
It does NOT simulate servo physics, current draw, or mechanical problems: passing
tests here says nothing about the real hand.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict

from app.device.base import DeviceBusy, DeviceEstopActive, DeviceRejected
from app.schemas.device import (
    PROTOCOL_VERSION,
    CommandState,
    CommandStatus,
    DeviceCommand,
    DeviceHealth,
    DeviceState,
)
from app.services.gesture_engine import CommandValidationError, MotionLimits, validate_frames

log = logging.getLogger(__name__)

HISTORY_SIZE = 16  # firmware keeps the same number of recent command IDs


class SimulatedDevice:
    simulated = True

    def __init__(self, limits: MotionLimits, rest_pose: list[int], time_scale: float = 1.0) -> None:
        self.limits = limits
        self.rest_pose = list(rest_pose)
        self.time_scale = max(0.0, time_scale)
        self.state = DeviceState.IDLE
        self.pose = list(rest_pose)
        self.current_command_id: str | None = None
        self.history: OrderedDict[str, CommandStatus] = OrderedDict()
        self.executed_log: list[str] = []  # command IDs actually executed (for tests)
        self._task: asyncio.Task | None = None
        self._started = time.monotonic()

    # ------------------------------------------------------------------ helpers
    def _record(self, command_id: str, state: CommandState, error: str | None = None) -> CommandStatus:
        status = CommandStatus(command_id=command_id, status=state, error=error)
        self.history[command_id] = status
        self.history.move_to_end(command_id)
        while len(self.history) > HISTORY_SIZE:
            self.history.popitem(last=False)
        return status

    async def _sleep_ms(self, ms: int) -> None:
        await asyncio.sleep(ms / 1000 * self.time_scale)

    # ---------------------------------------------------------------- interface
    async def health(self) -> DeviceHealth:
        return DeviceHealth(
            device="bionic-hand-sim", firmware="sim", protocol=PROTOCOL_VERSION, state=self.state,
            uptime_ms=int((time.monotonic() - self._started) * 1000),
            actuators=self.limits.actuator_count, current_command_id=self.current_command_id,
            calibrated=True, simulated=True,
        )

    async def send(self, command: DeviceCommand) -> CommandStatus:
        previous = self.history.get(command.command_id)
        if previous is not None:  # duplicate: report, never re-execute
            return previous.model_copy(update={"duplicate": True})
        if self.state == DeviceState.ESTOP:
            raise DeviceEstopActive("estop latched")
        if self.state == DeviceState.EXECUTING:
            raise DeviceBusy(self.current_command_id or "")
        try:
            validate_frames(command.frames, self.pose, self.limits)
        except CommandValidationError as exc:
            raise DeviceRejected("invalid_command", str(exc)) from exc

        self.state = DeviceState.EXECUTING
        self.current_command_id = command.command_id
        status = self._record(command.command_id, CommandState.ACCEPTED)
        self._task = asyncio.create_task(self._run(command))
        return status

    async def _run(self, command: DeviceCommand) -> None:
        self._record(command.command_id, CommandState.EXECUTING)
        try:
            for frame in command.frames:
                await self._sleep_ms(frame.move_ms)
                self.pose = list(frame.p)
                await self._sleep_ms(frame.hold_ms)
            if command.return_to_rest:
                await self._sleep_ms(self.limits.return_to_rest_ms)
                self.pose = list(self.rest_pose)
        except asyncio.CancelledError:
            self._record(command.command_id, CommandState.ABORTED, "estop")
            raise
        self.executed_log.append(command.command_id)
        self._record(command.command_id, CommandState.COMPLETED)
        self.state = DeviceState.IDLE
        self.current_command_id = None

    async def status(self, command_id: str) -> CommandStatus:
        return self.history.get(command_id) or CommandStatus(command_id=command_id, status=CommandState.UNKNOWN)

    async def stop(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self.state = DeviceState.ESTOP
        self.current_command_id = None
        log.warning("SIM: emergency stop latched")

    async def reset(self) -> None:
        if self.state == DeviceState.ESTOP:
            self.state = DeviceState.IDLE
            self.pose = list(self.rest_pose)  # real firmware relaxes; next move starts from rest

    async def aclose(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
