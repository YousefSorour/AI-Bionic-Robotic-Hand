"""HTTP routes of the backend API (v1)."""

from __future__ import annotations

import hmac

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from app.container import Container
from app.device.base import DeviceError, DeviceUnavailable
from app.schemas.api import ExecutionResult, Interpretation, InterpretRequest, MessageRequest, MessageResult
from app.schemas.device import DeviceHealth
from app.services.orchestrator import RequestInProgress

router = APIRouter(prefix="/api/v1")


def get_container(request: Request) -> Container:
    return request.app.state.container


def require_api_key(
    container: Container = Depends(get_container), x_api_key: str | None = Header(default=None)
) -> None:
    expected = container.settings.backend_api_key.get_secret_value()
    if not expected:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "BACKEND_API_KEY is not configured")
    # Compare bytes: compare_digest raises TypeError on non-ASCII str (header is latin-1 decoded).
    if not x_api_key or not hmac.compare_digest(x_api_key.encode("utf-8", "surrogateescape"), expected.encode()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid or missing X-API-Key")


Auth = Depends(require_api_key)


@router.get("/gestures", dependencies=[Auth])
async def list_gestures(c: Container = Depends(get_container)) -> dict:
    lib = c.engine.library
    return {
        "target_sign_language": lib.target_sign_language,
        "notice": lib.notice,
        "actuators": [a.key for a in lib.actuators],
        "gestures": [
            {
                "gesture_id": g.gesture_id, "name_ar": g.name_ar, "name_en": g.name_en,
                "handshape": g.handshape,
                "linguistic_validation": g.linguistic_validation.status,
                "mechanical_validation": g.mechanical_validation.status,
            }
            for g in lib.gestures
        ],
        "intents": [
            {"intent_id": i.intent_id, "label_ar": i.label_ar, "gesture_id": i.gesture_id}
            for i in lib.intents
        ],
    }


@router.post("/interpret", dependencies=[Auth])
async def interpret(body: InterpretRequest, c: Container = Depends(get_container)) -> Interpretation:
    """Dry run: run the AI pipeline without touching the hardware."""
    return await c.agent.interpret(body.text)


@router.post("/messages", dependencies=[Auth])
async def process_message(body: MessageRequest, c: Container = Depends(get_container)) -> MessageResult:
    try:
        return await c.orchestrator.process_message(body)
    except RequestInProgress:
        raise HTTPException(status.HTTP_409_CONFLICT, "this request_id is already being processed")


@router.post("/gestures/{gesture_id}/execute", dependencies=[Auth])
async def execute_gesture(
    gesture_id: str,
    request_id: str = Query(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_.:-]+$"),
    c: Container = Depends(get_container),
) -> ExecutionResult:
    """Run a library gesture directly (bypasses the AI). For mechanical testing/calibration."""
    if c.engine.get_gesture(gesture_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"unknown gesture {gesture_id}")
    return await c.orchestrator.execute_gesture(gesture_id, request_id)


@router.get("/device", dependencies=[Auth])
async def device_health(c: Container = Depends(get_container)) -> DeviceHealth:
    try:
        return await c.device.health()
    except DeviceUnavailable as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"device offline: {exc}")
    except DeviceError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc))


@router.post("/device/stop", dependencies=[Auth])
async def device_stop(c: Container = Depends(get_container)) -> dict:
    try:
        await c.device.stop()
    except DeviceError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"e-stop could not be delivered: {exc}")
    return {"stopped": True}


@router.post("/device/reset", dependencies=[Auth])
async def device_reset(c: Container = Depends(get_container)) -> dict:
    try:
        await c.device.reset()
    except DeviceError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc))
    return {"reset": True}
