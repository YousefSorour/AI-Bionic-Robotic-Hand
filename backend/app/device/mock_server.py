"""A fake ESP32 that speaks protocol v1 over HTTP, backed by SimulatedDevice.

Run it with `python tools/mock_esp32.py`, then set DEVICE_MODE=http and
DEVICE_BASE_URL=http://127.0.0.1:8081 to exercise the real HTTP client path.
Status codes and JSON bodies match what the firmware returns (esp32/src/http_api.cpp).
"""

from __future__ import annotations

import hmac

from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.device.base import DeviceBusy, DeviceEstopActive, DeviceRejected
from app.device.simulated import SimulatedDevice
from app.schemas.device import DeviceCommand


def create_mock_device_app(device: SimulatedDevice, token: str) -> FastAPI:
    app = FastAPI(title="Mock ESP32 (bionic hand)")

    def unauthorized(provided: str | None) -> JSONResponse | None:
        if not token or not provided or not hmac.compare_digest(provided.encode("utf-8", "surrogateescape"), token.encode()):
            return JSONResponse({"error": "unauthorized"}, status_code=401)
        return None

    @app.get("/api/v1/health")
    async def health():
        return (await device.health()).model_dump(mode="json")

    @app.post("/api/v1/commands")
    async def commands(request: Request, x_device_token: str | None = Header(default=None)):
        if (resp := unauthorized(x_device_token)) is not None:
            return resp
        try:
            command = DeviceCommand.model_validate(await request.json())
        except (ValidationError, ValueError) as exc:
            return JSONResponse({"error": "invalid_json", "message": str(exc)[:200]}, status_code=400)
        try:
            status = await device.send(command)
        except DeviceBusy:
            return JSONResponse({"error": "busy"}, status_code=409)
        except DeviceEstopActive:
            return JSONResponse({"error": "estop_active"}, status_code=423)
        except DeviceRejected as exc:
            return JSONResponse({"error": exc.code, "message": str(exc)}, status_code=400)
        return JSONResponse(status.model_dump(mode="json"), status_code=200 if status.duplicate else 202)

    @app.get("/api/v1/command")
    async def command_status(id: str | None = None, x_device_token: str | None = Header(default=None)):
        if (resp := unauthorized(x_device_token)) is not None:
            return resp
        if not id:  # firmware answers 400 missing_id, not FastAPI's 422
            return JSONResponse({"error": "missing_id"}, status_code=400)
        return (await device.status(id)).model_dump(mode="json")

    @app.post("/api/v1/stop")
    async def stop(x_device_token: str | None = Header(default=None)):
        if (resp := unauthorized(x_device_token)) is not None:
            return resp
        await device.stop()
        return {"state": device.state.value}

    @app.post("/api/v1/reset")
    async def reset(x_device_token: str | None = Header(default=None)):
        if (resp := unauthorized(x_device_token)) is not None:
            return resp
        await device.reset()
        return {"state": device.state.value}

    return app
