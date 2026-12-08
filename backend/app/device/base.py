"""Device client interface + errors shared by the simulated and HTTP implementations."""

from __future__ import annotations

from typing import Protocol

from app.schemas.device import CommandStatus, DeviceCommand, DeviceHealth


class DeviceError(Exception):
    """Base class for device problems."""


class DeviceUnavailable(DeviceError):
    """Device unreachable (offline, Wi-Fi down, wrong IP, timeout)."""


class DeviceBusy(DeviceError):
    """Device is executing another command."""


class DeviceEstopActive(DeviceError):
    """Emergency stop is latched; a reset is required before moving again."""


class DeviceRejected(DeviceError):
    """Device refused the command (validation error, bad token, ...)."""

    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(f"{code}: {message}" if message else code)
        self.code = code


class DeviceClient(Protocol):
    simulated: bool

    async def health(self) -> DeviceHealth: ...
    async def send(self, command: DeviceCommand) -> CommandStatus: ...
    async def status(self, command_id: str) -> CommandStatus: ...
    async def stop(self) -> None: ...
    async def reset(self) -> None: ...
    async def aclose(self) -> None: ...
