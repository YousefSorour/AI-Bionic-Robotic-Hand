"""HTTP device client against the mock ESP32 server, and the public backend API."""

import asyncio

import httpx
import pytest

from app.device.base import DeviceEstopActive, DeviceRejected
from app.device.http_client import HttpDeviceClient
from app.device.mock_server import create_mock_device_app
from app.schemas.device import CommandState, DeviceCommand, Frame
from tests.conftest import API_KEY

TOKEN = "device-secret"


@pytest.fixture
async def http_device(sim_device):
    app = create_mock_device_app(sim_device, TOKEN)
    client = HttpDeviceClient("http://esp32", TOKEN, transport=httpx.ASGITransport(app=app))
    yield client
    await client.aclose()


def cmd(cid="c1", p=(100, 100, 100, 100, 100)):
    return DeviceCommand(command_id=cid, gesture_id="FIST", frames=[Frame(p=list(p), move_ms=700, hold_ms=0)])


async def wait_done(device, cid):
    for _ in range(100):
        s = await device.status(cid)
        if s.status.is_terminal:
            return s
        await asyncio.sleep(0.001)
    raise AssertionError("never finished")


async def test_http_roundtrip(http_device, sim_device):
    health = await http_device.health()
    assert health.protocol == 1 and health.state.value == "idle"
    accepted = await http_device.send(cmd())
    assert accepted.status is CommandState.ACCEPTED and not accepted.duplicate
    assert (await wait_done(http_device, "c1")).status is CommandState.COMPLETED
    again = await http_device.send(cmd())
    assert again.duplicate and again.status is CommandState.COMPLETED
    assert sim_device.executed_log == ["c1"]


async def test_mock_device_over_http_is_reported_as_simulated(container, http_device):
    from app.services.orchestrator import Orchestrator

    orch = Orchestrator(container.agent, container.engine, http_device, require_validated_gestures=False,
                        poll_interval_s=0.001, completion_margin_s=0.5)
    r = await orch.execute_gesture("FIST", "sim-check")
    assert r.status.value == "completed"
    assert r.simulated is True  # HttpDeviceClient itself is "real"; the device says it is a simulator


async def test_http_unknown_command(http_device):
    assert (await http_device.status("never-sent")).status is CommandState.UNKNOWN


async def test_http_bad_token(sim_device):
    app = create_mock_device_app(sim_device, TOKEN)
    client = HttpDeviceClient("http://esp32", "wrong", transport=httpx.ASGITransport(app=app))
    with pytest.raises(DeviceRejected) as exc:
        await client.send(cmd())
    assert exc.value.code == "unauthorized"
    assert sim_device.executed_log == []
    await client.aclose()


async def test_http_unsafe_command_rejected(http_device, sim_device):
    unsafe = DeviceCommand(command_id="fast", gesture_id="X", frames=[Frame(p=[100] * 5, move_ms=150, hold_ms=0)])
    with pytest.raises(DeviceRejected) as exc:
        await http_device.send(unsafe)
    assert exc.value.code == "invalid_command"
    assert sim_device.executed_log == []


async def test_http_estop(http_device):
    await http_device.stop()
    with pytest.raises(DeviceEstopActive):
        await http_device.send(cmd("c2"))
    await http_device.reset()
    await http_device.send(cmd("c3"))


# ------------------------------------------------------------------ backend API
HEADERS = {"X-API-Key": API_KEY}


async def test_health_is_public(api):
    r = await api.get("/health")
    assert r.status_code == 200 and r.json()["device_mode"] == "simulated"


@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}])
async def test_api_requires_key(api, headers):
    r = await api.post("/api/v1/messages", json={"text": "hi", "request_id": "x"}, headers=headers)
    assert r.status_code == 401


async def test_api_message_end_to_end(api):
    r = await api.post("/api/v1/messages", json={"text": "السلام عليكم", "request_id": "tg-5-9"}, headers=HEADERS)
    body = r.json()
    assert r.status_code == 200
    assert body["interpretation"]["intent_id"] == "GREETING"
    assert body["execution"]["status"] == "completed"


async def test_api_rejects_oversized_text(api):
    r = await api.post("/api/v1/messages", json={"text": "a" * 501, "request_id": "x"}, headers=HEADERS)
    assert r.status_code == 422


async def test_api_interpret_is_dry_run(api, sim_device):
    r = await api.post("/api/v1/interpret", json={"text": "تمام"}, headers=HEADERS)
    assert r.json()["gesture_id"] == "THUMB_UP"
    assert sim_device.executed_log == []


async def test_api_gestures_and_device(api):
    g = (await api.get("/api/v1/gestures", headers=HEADERS)).json()
    assert {x["gesture_id"] for x in g["gestures"]} >= {"OPEN_HAND", "FIST"}
    d = (await api.get("/api/v1/device", headers=HEADERS)).json()
    assert d["simulated"] is True


async def test_api_direct_execute_and_stop(api):
    r = await api.post("/api/v1/gestures/FIST/execute", params={"request_id": "cal-1"}, headers=HEADERS)
    assert r.json()["status"] == "completed"
    assert (await api.post("/api/v1/gestures/NOPE/execute", params={"request_id": "x"}, headers=HEADERS)).status_code == 404
    assert (await api.post("/api/v1/device/stop", headers=HEADERS)).json() == {"stopped": True}
    r = await api.post("/api/v1/gestures/FIST/execute", params={"request_id": "cal-2"}, headers=HEADERS)
    assert r.json()["status"] == "estop_active"


async def test_non_ascii_api_key_is_401_not_500(api):
    r = await api.get("/api/v1/device", headers={"X-API-Key": "café".encode("latin-1")})
    assert r.status_code == 401


async def test_direct_execute_validates_request_id(api):
    r = await api.post("/api/v1/gestures/FIST/execute", params={"request_id": "bad id!"}, headers=HEADERS)
    assert r.status_code == 422


def test_frame_rejects_float_and_bool():
    from pydantic import ValidationError
    for bad in ([50.0, 0, 0, 0, 0], [True, 0, 0, 0, 0]):
        with pytest.raises(ValidationError):
            Frame(p=bad, move_ms=600, hold_ms=0)
