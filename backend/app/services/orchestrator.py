"""Ties the pipeline together: message -> AI agent -> gesture engine -> device.

Guarantees:
* Idempotency - the same request_id is processed at most once; repeats get the
  cached result (Telegram may re-deliver updates).
* One message at a time - a second request while the hand moves gets BUSY
  immediately instead of queuing up surprise movements. A multi-sign sentence
  holds the device for all its signs and stops at the first failure.
* Completion is confirmed by the device, never assumed. If the device does not
  report completion in time, the backend sends an emergency stop.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict

from app.device.base import (
    DeviceBusy,
    DeviceClient,
    DeviceError,
    DeviceEstopActive,
    DeviceRejected,
    DeviceUnavailable,
)
from app.schemas.api import (
    ExecutionResult,
    ExecutionStatus,
    InterpretationStatus,
    MessageRequest,
    MessageResult,
)
from app.schemas.device import CommandState, DeviceState
from app.services.ai_agent import AIAgent
from app.services.gesture_engine import CommandValidationError, GestureEngine

log = logging.getLogger(__name__)

RESULT_CACHE_SIZE = 256


class RequestInProgress(Exception):
    pass


class Orchestrator:
    def __init__(
        self,
        agent: AIAgent,
        engine: GestureEngine,
        device: DeviceClient,
        *,
        require_validated_gestures: bool,
        poll_interval_s: float,
        completion_margin_s: float,
    ) -> None:
        self.agent = agent
        self.engine = engine
        self.device = device
        self.require_validated = require_validated_gestures
        self.poll_interval_s = poll_interval_s
        self.completion_margin_s = completion_margin_s
        self._device_lock = asyncio.Lock()
        self._results: OrderedDict[str, MessageResult] = OrderedDict()
        self._in_flight: set[str] = set()

    # ------------------------------------------------------------- messages
    async def process_message(self, req: MessageRequest) -> MessageResult:
        if (cached := self._results.get(req.request_id)) is not None:
            log.info("request %s already processed; returning cached result", req.request_id)
            return cached
        if req.request_id in self._in_flight:
            raise RequestInProgress(req.request_id)
        self._in_flight.add(req.request_id)
        try:
            interpretation = await self.agent.interpret(req.text)
            log.info(
                "request=%s sender=%s status=%s signs=%s method=%s conf=%.2f",
                req.request_id, req.sender_id, interpretation.status.value,
                [s.gesture_id or f"({s.intent_id})" for s in interpretation.signs],
                interpretation.method, interpretation.confidence,
            )
            gestures = [s.gesture_id for s in interpretation.signs if s.gesture_id]
            if interpretation.status is InterpretationStatus.SUCCESS and gestures:
                steps = await self.execute_sequence(gestures, req.request_id)
                execution = self._summarise(steps)
            else:
                steps = []
                execution = ExecutionResult(status=ExecutionStatus.NOT_EXECUTED, simulated=self.device.simulated)
            result = MessageResult(
                request_id=req.request_id, interpretation=interpretation, execution=execution, steps=steps
            )
            self._remember(req.request_id, result)
            return result
        finally:
            self._in_flight.discard(req.request_id)

    def _remember(self, request_id: str, result: MessageResult) -> None:
        # Transient failures are not cached, so the user can simply resend.
        if result.execution.status in {ExecutionStatus.BUSY, ExecutionStatus.DEVICE_OFFLINE}:
            return
        self._results[request_id] = result
        while len(self._results) > RESULT_CACHE_SIZE:
            self._results.popitem(last=False)

    @staticmethod
    def _summarise(steps: list[ExecutionResult]) -> ExecutionResult:
        """Overall result: the first non-completed step, else the last step with the total duration."""
        failed = next((s for s in steps if s.status is not ExecutionStatus.COMPLETED), None)
        if failed is not None:
            return failed
        total = sum(s.duration_ms or 0 for s in steps)
        return steps[-1].model_copy(update={"duration_ms": total})

    # ------------------------------------------------------------ execution
    async def execute_sequence(self, gesture_ids: list[str], request_id: str) -> list[ExecutionResult]:
        """Run gestures one after another; stop at the first that does not complete."""
        if self._device_lock.locked():
            gesture = self.engine.get_gesture(gesture_ids[0])
            return [ExecutionResult(
                status=ExecutionStatus.BUSY, gesture_id=gesture_ids[0], simulated=self.device.simulated,
                gesture_name_ar=gesture.name_ar if gesture else None,
            )]
        results: list[ExecutionResult] = []
        async with self._device_lock:
            for i, gesture_id in enumerate(gesture_ids):
                # Single-sign messages keep the plain request_id (stable command_ids).
                step_id = request_id if len(gesture_ids) == 1 else f"{request_id}.{i}"
                result = await self._execute_locked(gesture_id, step_id)
                results.append(result)
                if result.status is not ExecutionStatus.COMPLETED:
                    break
        return results

    async def execute_gesture(self, gesture_id: str, request_id: str) -> ExecutionResult:
        return (await self.execute_sequence([gesture_id], request_id))[0]

    async def _execute_locked(self, gesture_id: str, request_id: str) -> ExecutionResult:
        gesture = self.engine.get_gesture(gesture_id)
        base = dict(gesture_id=gesture_id, simulated=self.device.simulated)
        if gesture is None:
            return ExecutionResult(status=ExecutionStatus.REJECTED, detail="unknown gesture", **base)
        base.update(gesture_name_ar=gesture.name_ar, gesture_verified=gesture.is_linguistically_verified)
        if self.require_validated and not gesture.is_linguistically_verified:
            return ExecutionResult(
                status=ExecutionStatus.BLOCKED, detail="gesture not linguistically verified", **base
            )
        # The caller (execute_sequence) holds self._device_lock.
        try:
            command = self.engine.build_command(gesture_id, request_id)
        except CommandValidationError as exc:
            log.error("gesture %s failed validation: %s", gesture_id, exc)
            return ExecutionResult(status=ExecutionStatus.REJECTED, detail=str(exc), **base)
        base["command_id"] = command.command_id

        try:
            health = await self.device.health()
        except DeviceUnavailable as exc:
            return ExecutionResult(status=ExecutionStatus.DEVICE_OFFLINE, detail=str(exc), **base)
        except DeviceRejected as exc:
            return ExecutionResult(status=ExecutionStatus.REJECTED, detail=str(exc), **base)
        if health.state is DeviceState.ESTOP:
            return ExecutionResult(status=ExecutionStatus.ESTOP_ACTIVE, **base)
        if health.state is DeviceState.EXECUTING:
            return ExecutionResult(status=ExecutionStatus.BUSY, **base)
        # A mock ESP32 over HTTP reports simulated=true; never claim a real hand moved.
        base["simulated"] = self.device.simulated or health.simulated
        if not health.calibrated:
            return ExecutionResult(status=ExecutionStatus.NOT_CALIBRATED, **base)
        if health.state is DeviceState.ERROR:
            return ExecutionResult(status=ExecutionStatus.FAILED, detail="device in error state", **base)

        started = time.monotonic()
        try:
            accepted = await self.device.send(command)
        except DeviceUnavailable as exc:
            # The device may have accepted the command and only the reply was lost.
            accepted = await self._probe_after_lost_send(command.command_id)
            if accepted is None:
                return ExecutionResult(status=ExecutionStatus.DEVICE_OFFLINE, detail=str(exc), **base)
        except DeviceBusy:
            return ExecutionResult(status=ExecutionStatus.BUSY, **base)
        except DeviceEstopActive:
            return ExecutionResult(status=ExecutionStatus.ESTOP_ACTIVE, **base)
        except DeviceRejected as exc:
            if exc.code == "not_calibrated":
                return ExecutionResult(status=ExecutionStatus.NOT_CALIBRATED, **base)
            return ExecutionResult(status=ExecutionStatus.REJECTED, detail=str(exc), **base)

        planned_s = command.planned_duration_ms(self.engine.limits.return_to_rest_ms) / 1000
        final = await self._wait_for_completion(
            command.command_id, accepted.status, planned_s + self.completion_margin_s
        )
        duration_ms = int((time.monotonic() - started) * 1000)

        if final is CommandState.COMPLETED:
            return ExecutionResult(status=ExecutionStatus.COMPLETED, duration_ms=duration_ms, **base)
        if final is None:
            return ExecutionResult(
                status=ExecutionStatus.TIMEOUT, duration_ms=duration_ms,
                detail="no completion report; emergency stop sent", **base,
            )
        return ExecutionResult(
            status=ExecutionStatus.FAILED, duration_ms=duration_ms, detail=f"device reported {final.value}", **base
        )

    async def _probe_after_lost_send(self, command_id: str):
        """Return the device's status if it did receive the command; otherwise make sure
        nothing is moving (best-effort e-stop) and return None."""
        try:
            status = await self.device.status(command_id)
        except DeviceError:
            status = None
        if status is not None and status.status is not CommandState.UNKNOWN:
            log.warning("send reply lost but device has command %s (%s)", command_id, status.status.value)
            return status
        try:
            await self.device.stop()
            log.warning("send failed and command state unknown: e-stop sent as a precaution")
        except DeviceError:
            log.error("send failed and the precautionary e-stop could not be delivered")
        return None

    async def _wait_for_completion(
        self, command_id: str, state: CommandState, timeout_s: float
    ) -> CommandState | None:
        deadline = time.monotonic() + timeout_s
        while not state.is_terminal:
            if time.monotonic() > deadline:
                log.error("command %s did not complete within %.1fs - sending e-stop", command_id, timeout_s)
                try:
                    await self.device.stop()
                except Exception:  # noqa: BLE001 - best effort, already failing
                    log.exception("e-stop after timeout also failed")
                return None
            await asyncio.sleep(self.poll_interval_s)
            try:
                state = (await self.device.status(command_id)).status
            except (DeviceUnavailable, DeviceRejected) as exc:  # e.g. Wi-Fi blip: keep polling until deadline
                log.warning("status poll failed: %s", exc)
        return state
