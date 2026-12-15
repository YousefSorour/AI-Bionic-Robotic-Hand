import asyncio

import httpx

from app.device.base import DeviceUnavailable
from app.device.http_client import HttpDeviceClient
from app.schemas.api import ExecutionStatus as E
from app.schemas.api import MessageRequest
from app.schemas.device import CommandState, CommandStatus
from app.services.orchestrator import Orchestrator


def make_orch(container, device=None, **kw):
    return Orchestrator(
        container.agent, container.engine, device or container.device,
        require_validated_gestures=kw.get("strict", False),
        poll_interval_s=0.001, completion_margin_s=kw.get("margin", 0.5),
    )


async def test_message_executes_gesture(container, sim_device):
    r = await container.orchestrator.process_message(MessageRequest(text="السلام عليكم", request_id="tg-1-1"))
    assert r.execution.status is E.COMPLETED
    assert r.execution.gesture_id == "OPEN_HAND"
    assert r.execution.simulated is True
    assert r.execution.gesture_verified is False
    assert len(sim_device.executed_log) == 1


async def test_repeated_request_never_moves_twice(container, sim_device):
    req = MessageRequest(text="تمام", request_id="tg-1-2")
    first = await container.orchestrator.process_message(req)
    second = await container.orchestrator.process_message(req)
    assert first == second
    assert len(sim_device.executed_log) == 1


async def test_device_level_dedup(container, sim_device):
    # Even bypassing the backend cache, the device refuses to re-run a command_id.
    orch = container.orchestrator
    await orch.execute_gesture("FIST", "same-id")
    r = await orch.execute_gesture("FIST", "same-id")
    assert r.status is E.COMPLETED
    assert len(sim_device.executed_log) == 1


async def test_unsupported_message_does_not_move(container, sim_device):
    r = await container.orchestrator.process_message(MessageRequest(text="شكرا", request_id="r"))
    assert r.execution.status is E.NOT_EXECUTED
    assert sim_device.executed_log == []


async def test_strict_mode_blocks_unverified(container, sim_device):
    orch = make_orch(container, strict=True)
    r = await orch.execute_gesture("OPEN_HAND", "r1")
    assert r.status is E.BLOCKED
    assert sim_device.executed_log == []


async def test_busy_while_moving(container, sim_device):
    sim_device.time_scale = 0.01  # make gestures take a little real time
    orch = container.orchestrator
    first = asyncio.create_task(orch.execute_gesture("FIST", "a"))
    await asyncio.sleep(0.005)
    second = await orch.execute_gesture("POINT_INDEX", "b")
    assert second.status is E.BUSY
    assert (await first).status is E.COMPLETED


async def test_estop_latched(container, sim_device):
    await sim_device.stop()
    r = await container.orchestrator.execute_gesture("FIST", "a")
    assert r.status is E.ESTOP_ACTIVE
    await sim_device.reset()
    assert (await container.orchestrator.execute_gesture("FIST", "b")).status is E.COMPLETED


async def test_uncalibrated_device_refused(container, sim_device):
    class Uncalibrated:
        simulated = False
        async def health(self):
            return (await sim_device.health()).model_copy(update={"calibrated": False})

    r = await make_orch(container, Uncalibrated()).execute_gesture("FIST", "a")
    assert r.status is E.NOT_CALIBRATED
    assert sim_device.executed_log == []


async def test_http_not_ready_maps_to_not_calibrated(container, sim_device):
    def handler(request):
        if request.url.path.endswith("/health"):
            return httpx.Response(200, json={"device": "d", "firmware": "f", "protocol": 1, "state": "idle",
                                             "uptime_ms": 1, "actuators": 3, "calibrated": True})
        return httpx.Response(503, json={"error": "not_ready", "message": "not_calibrated"})

    device = HttpDeviceClient("http://hand", "tok", transport=httpx.MockTransport(handler))
    r = await make_orch(container, device).execute_gesture("FIST", "a")
    assert r.status is E.NOT_CALIBRATED
    await device.aclose()


async def test_offline_device(container):
    def refuse(request):
        raise httpx.ConnectError("no route to host")

    device = HttpDeviceClient("http://hand", "tok", transport=httpx.MockTransport(refuse), send_retries=0)
    r = await make_orch(container, device).execute_gesture("FIST", "a")
    assert r.status is E.DEVICE_OFFLINE
    await device.aclose()


async def test_offline_result_not_cached(container):
    class Offline:
        simulated = False
        async def health(self):
            raise DeviceUnavailable("down")

    orch = make_orch(container, Offline())
    req = MessageRequest(text="تمام", request_id="r-offline")
    assert (await orch.process_message(req)).execution.status is E.DEVICE_OFFLINE
    orch.device = container.device  # device comes back; user resends the same message
    assert (await orch.process_message(req)).execution.status is E.COMPLETED


async def test_timeout_triggers_estop(container, sim_device):
    class Stuck:
        """Accepts commands but never reports completion."""
        simulated = True
        stopped = False
        async def health(self):
            return await sim_device.health()
        async def send(self, cmd):
            return CommandStatus(command_id=cmd.command_id, status=CommandState.EXECUTING)
        async def status(self, cid):
            return CommandStatus(command_id=cid, status=CommandState.EXECUTING)
        async def stop(self):
            Stuck.stopped = True

    # Margin is negative so the deadline passes immediately (the gesture "plans" ~2.6 s).
    r = await make_orch(container, Stuck(), margin=-10).execute_gesture("FIST", "a")
    assert r.status is E.TIMEOUT
    assert Stuck.stopped


async def test_lost_send_reply_still_tracks_the_gesture(container, sim_device):
    """Device accepted the command but the HTTP reply was lost: keep tracking it."""
    class LossyReply:
        simulated = True
        async def health(self): return await sim_device.health()
        async def send(self, cmd):
            await sim_device.send(cmd)
            raise DeviceUnavailable("reply lost")
        async def status(self, cid): return await sim_device.status(cid)
        async def stop(self): await sim_device.stop()

    r = await make_orch(container, LossyReply()).execute_gesture("FIST", "lossy")
    assert r.status is E.COMPLETED
    assert len(sim_device.executed_log) == 1


async def test_failed_send_with_unknown_state_sends_precautionary_stop(container, sim_device):
    class NeverArrives:
        simulated = True
        stopped = False
        async def health(self): return await sim_device.health()
        async def send(self, cmd): raise DeviceUnavailable("down")
        async def status(self, cid): return CommandStatus(command_id=cid, status=CommandState.UNKNOWN)
        async def stop(self): NeverArrives.stopped = True

    r = await make_orch(container, NeverArrives()).execute_gesture("FIST", "x")
    assert r.status is E.DEVICE_OFFLINE and NeverArrives.stopped


async def test_malformed_status_reply_does_not_crash(container, sim_device):
    def handler(request):
        path = request.url.path
        if path.endswith("/health"):
            return httpx.Response(200, json={"device": "d", "firmware": "f", "protocol": 1, "state": "idle",
                                             "uptime_ms": 1, "actuators": 3, "calibrated": True})
        if path.endswith("/commands"):
            return httpx.Response(202, json={"command_id": "c", "status": "accepted"})
        if path.endswith("/stop"):
            return httpx.Response(200, json={"state": "estop"})
        return httpx.Response(200, text="<html>garbage</html>")

    device = HttpDeviceClient("http://hand", "tok", transport=httpx.MockTransport(handler))
    r = await make_orch(container, device, margin=-10).execute_gesture("FIST", "m")
    assert r.status is E.TIMEOUT  # polled garbage until the deadline, then e-stopped
    await device.aclose()


# ------------------------------------------------------------------ sentences
async def test_sentence_executes_all_signs_in_order(container, sim_device):
    r = await container.orchestrator.process_message(
        MessageRequest(text="السلام عليكم، بحبك، تمام", request_id="tg-9-1"))
    assert r.execution.status is E.COMPLETED
    assert [s.gesture_id for s in r.steps] == ["OPEN_HAND", "ILY_SHAPE", "THUMB_UP"]
    assert len(sim_device.executed_log) == 3
    assert len(set(sim_device.executed_log)) == 3  # distinct command ids per step


async def test_sentence_skips_unperformable_meaning(container, sim_device):
    r = await container.orchestrator.process_message(MessageRequest(text="شكرا تمام", request_id="tg-9-2"))
    assert r.execution.status is E.COMPLETED
    assert [s.gesture_id for s in r.steps] == ["THUMB_UP"]


async def test_sentence_stops_at_first_failure(container, sim_device):
    class StopAfterFirst:
        simulated = True
        def __init__(self): self.sent = 0
        async def health(self): return await sim_device.health()
        async def send(self, cmd):
            self.sent += 1
            if self.sent == 2:
                await sim_device.stop()  # someone hits the e-stop between signs
            return await sim_device.send(cmd)
        async def status(self, cid): return await sim_device.status(cid)
        async def stop(self): await sim_device.stop()

    dev = StopAfterFirst()
    r = await make_orch(container, dev).process_message(
        MessageRequest(text="واحد اتنين تلاته", request_id="tg-9-3"))
    assert [s.status for s in r.steps] == [E.COMPLETED, E.ESTOP_ACTIVE]
    assert r.execution.status is E.ESTOP_ACTIVE
    assert dev.sent == 2  # the third sign was never sent


async def test_repeated_sentence_never_moves_twice(container, sim_device):
    req = MessageRequest(text="واحد اتنين", request_id="tg-9-4")
    await container.orchestrator.process_message(req)
    await container.orchestrator.process_message(req)
    assert len(sim_device.executed_log) == 2
