from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from app.config import DeviceMode, Settings
from app.container import Container, build_container
from app.device.simulated import SimulatedDevice
from app.main import create_app
from app.services.gesture_engine import GestureEngine, MotionLimits

API_KEY = "test-api-key"


@pytest.fixture
def settings() -> Settings:
    return Settings(
        _env_file=None,  # never read the developer's real .env in tests
        backend_api_key=API_KEY,
        device_mode=DeviceMode.SIMULATED,
        sim_time_scale=0.0,
        device_poll_interval_s=0.001,
        device_completion_margin_s=0.5,
        llm_enabled=False,
    )


@pytest.fixture
def limits(settings: Settings) -> MotionLimits:
    return MotionLimits.from_settings(settings)


@pytest.fixture
def engine(settings: Settings, limits: MotionLimits) -> GestureEngine:
    return GestureEngine.from_file(settings.gesture_library_path, limits)


@pytest.fixture
def sim_device(limits: MotionLimits, engine: GestureEngine) -> SimulatedDevice:
    return SimulatedDevice(limits, engine.rest_list, time_scale=0.0)


@pytest.fixture
def container(settings: Settings, sim_device: SimulatedDevice) -> Container:
    return build_container(settings, device=sim_device)


@pytest.fixture
async def api(settings: Settings, container: Container):
    app = create_app(settings, container)
    app.state.container = container  # ASGITransport does not run the lifespan
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        yield client


class FakeMessagesAPI:
    """Stands in for client.beta.messages: returns a canned structured-output reply."""

    def __init__(self, payload: str | None, stop_reason: str = "end_turn") -> None:
        self.payload = payload
        self.stop_reason = stop_reason
        self.calls: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        content = [] if self.payload is None else [SimpleNamespace(type="text", text=self.payload)]
        return SimpleNamespace(stop_reason=self.stop_reason, content=content)
