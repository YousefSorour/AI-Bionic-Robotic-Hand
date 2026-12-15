"""Builds the application's components from Settings (simple manual dependency wiring)."""

from __future__ import annotations

import logging
from dataclasses import dataclass

from app.config import DeviceMode, Settings
from app.device.base import DeviceClient
from app.device.http_client import HttpDeviceClient
from app.device.simulated import SimulatedDevice
from app.services.ai_agent import AIAgent
from app.services.gesture_engine import GestureEngine, MotionLimits
from app.services.llm_classifier import LLMIntentClassifier
from app.services.orchestrator import Orchestrator
from app.services.sign_translator import SignTranslator

log = logging.getLogger(__name__)


@dataclass
class Container:
    settings: Settings
    engine: GestureEngine
    agent: AIAgent
    device: DeviceClient
    orchestrator: Orchestrator


def build_container(settings: Settings, device: DeviceClient | None = None,
                    llm: LLMIntentClassifier | None = None) -> Container:
    limits = MotionLimits.from_settings(settings)
    engine = GestureEngine.from_file(settings.gesture_library_path, limits)

    if llm is None and settings.llm_enabled:
        llm = LLMIntentClassifier(
            list(engine.intents.values()), model=settings.llm_model,
            effort=settings.llm_effort, timeout_s=settings.llm_timeout_s,
        )
    agent = AIAgent(
        SignTranslator(engine),
        target_language=engine.library.target_sign_language,
        confidence_threshold=settings.llm_confidence_threshold,
        llm=llm,
        max_signs=settings.max_signs_per_message,
    )

    if device is None:
        if settings.device_mode is DeviceMode.HTTP:
            token = settings.device_token.get_secret_value()
            if not token:
                raise RuntimeError("DEVICE_MODE=http requires DEVICE_TOKEN to be set")
            device = HttpDeviceClient(
                settings.device_base_url, token,
                timeout_s=settings.device_http_timeout_s, send_retries=settings.device_send_retries,
            )
        else:
            device = SimulatedDevice(limits, engine.rest_list, time_scale=settings.sim_time_scale)

    orchestrator = Orchestrator(
        agent, engine, device,
        require_validated_gestures=settings.require_validated_gestures,
        poll_interval_s=settings.device_poll_interval_s,
        completion_margin_s=settings.device_completion_margin_s,
    )
    log.info(
        "ready: %d gestures, %d intents, device=%s, llm=%s, strict_validation=%s",
        len(engine.gestures), len(engine.intents),
        "simulated" if device.simulated else settings.device_base_url,
        settings.llm_model if llm else "disabled", settings.require_validated_gestures,
    )
    return Container(settings, engine, agent, device, orchestrator)
