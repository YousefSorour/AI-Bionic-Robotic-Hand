"""Thin async client for the FastAPI backend. The bot holds no AI or hardware logic."""

from __future__ import annotations

from typing import Any

import httpx


class BackendError(Exception):
    pass


class BackendClient:
    def __init__(self, base_url: str, api_key: str, timeout_s: float = 30.0) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"), timeout=timeout_s, headers={"X-API-Key": api_key}
        )

    async def _call(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            resp = await self._client.request(method, path, **kwargs)
        except httpx.TransportError as exc:
            raise BackendError(f"backend unreachable: {exc.__class__.__name__}") from exc
        if resp.status_code >= 400:
            try:
                detail = resp.json().get("detail", resp.text)
            except ValueError:
                detail = resp.text
            raise BackendError(f"backend HTTP {resp.status_code}: {detail}")
        return resp.json()

    async def process_message(self, text: str, request_id: str, sender_id: str) -> dict:
        return await self._call(
            "POST", "/api/v1/messages", json={"text": text, "request_id": request_id, "sender_id": sender_id}
        )

    async def execute_gesture(self, gesture_id: str, request_id: str) -> dict:
        return await self._call("POST", f"/api/v1/gestures/{gesture_id}/execute", params={"request_id": request_id})

    async def gestures(self) -> dict:
        return await self._call("GET", "/api/v1/gestures")

    async def device(self) -> dict:
        return await self._call("GET", "/api/v1/device")

    async def stop(self) -> dict:
        return await self._call("POST", "/api/v1/device/stop")

    async def reset(self) -> dict:
        return await self._call("POST", "/api/v1/device/reset")

    async def aclose(self) -> None:
        await self._client.aclose()
