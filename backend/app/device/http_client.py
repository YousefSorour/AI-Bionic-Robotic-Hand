"""HTTP client for the real ESP32 firmware (protocol v1, docs/COMMUNICATION_PROTOCOL.md)."""

from __future__ import annotations

import logging

import httpx
from pydantic import ValidationError

from app.device.base import DeviceBusy, DeviceEstopActive, DeviceRejected, DeviceUnavailable
from app.schemas.device import PROTOCOL_VERSION, CommandStatus, DeviceCommand, DeviceHealth

log = logging.getLogger(__name__)


class HttpDeviceClient:
    simulated = False

    def __init__(
        self,
        base_url: str,
        token: str,
        timeout_s: float = 3.0,
        send_retries: int = 2,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            timeout=timeout_s,
            headers={"X-Device-Token": token},
            transport=transport,
        )
        self.send_retries = send_retries

    async def _request(self, method: str, path: str, **kwargs) -> httpx.Response:
        try:
            return await self._client.request(method, path, **kwargs)
        except httpx.TransportError as exc:  # connect error, timeout, DNS failure...
            raise DeviceUnavailable(f"{method} {path}: {exc.__class__.__name__}") from exc

    @staticmethod
    def _raise_for_error(resp: httpx.Response) -> None:
        if resp.status_code < 400:
            return
        try:
            body = resp.json()
        except ValueError:
            body = {}
        code = body.get("error", f"http_{resp.status_code}")
        message = body.get("message", "")
        if resp.status_code == 409:
            raise DeviceBusy(message or code)
        if resp.status_code == 423:
            raise DeviceEstopActive(message or code)
        if resp.status_code == 503 and code == "not_ready":  # device is up but refuses (e.g. not calibrated)
            raise DeviceRejected(message or code, "device not ready")
        if resp.status_code >= 500:
            raise DeviceUnavailable(f"device error {resp.status_code}: {code}")
        raise DeviceRejected(code, message)

    @staticmethod
    def _parse(model, resp: httpx.Response):
        try:
            return model.model_validate(resp.json())
        except (ValueError, ValidationError) as exc:  # non-JSON or wrong shape
            raise DeviceRejected("bad_response", f"{resp.request.url.path}: {exc.__class__.__name__}") from exc

    async def health(self) -> DeviceHealth:
        resp = await self._request("GET", "/api/v1/health")
        self._raise_for_error(resp)
        health = self._parse(DeviceHealth, resp)
        if health.protocol != PROTOCOL_VERSION:
            raise DeviceRejected("protocol_mismatch", f"device speaks v{health.protocol}, backend v{PROTOCOL_VERSION}")
        return health

    async def send(self, command: DeviceCommand) -> CommandStatus:
        # Safe to retry: the device de-duplicates on command_id, so a retry after a
        # lost response returns the existing status instead of moving twice.
        last_exc: DeviceUnavailable | None = None
        for attempt in range(self.send_retries + 1):
            try:
                resp = await self._request("POST", "/api/v1/commands", json=command.model_dump())
            except DeviceUnavailable as exc:
                last_exc = exc
                log.warning("send attempt %d failed: %s", attempt + 1, exc)
                continue
            self._raise_for_error(resp)
            return self._parse(CommandStatus, resp)
        assert last_exc is not None
        raise last_exc

    async def status(self, command_id: str) -> CommandStatus:
        resp = await self._request("GET", "/api/v1/command", params={"id": command_id})
        self._raise_for_error(resp)
        return self._parse(CommandStatus, resp)

    async def stop(self) -> None:
        # The e-stop is retried (it is idempotent), unlike most requests.
        last: DeviceUnavailable | None = None
        for _ in range(3):
            try:
                resp = await self._request("POST", "/api/v1/stop")
            except DeviceUnavailable as exc:
                last = exc
                continue
            self._raise_for_error(resp)
            return
        assert last is not None
        raise last

    async def reset(self) -> None:
        resp = await self._request("POST", "/api/v1/reset")
        self._raise_for_error(resp)

    async def aclose(self) -> None:
        await self._client.aclose()
