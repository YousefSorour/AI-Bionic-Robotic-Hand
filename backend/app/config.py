"""Application settings, loaded from environment variables / the repo-root .env file.

Secrets (API keys, tokens) are only ever read from the environment, never hard-coded.
"""

from __future__ import annotations

from enum import Enum
from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]


class DeviceMode(str, Enum):
    SIMULATED = "simulated"  # in-process fake ESP32, no hardware needed
    HTTP = "http"  # real ESP32 (or tools/mock_esp32.py) over Wi-Fi


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    # --- Backend API -------------------------------------------------------
    # Shared secret the Telegram bot (and any other client) must send as X-API-Key.
    backend_api_key: SecretStr = Field(default=SecretStr(""))

    # --- Gesture library ---------------------------------------------------
    gesture_library_path: Path = REPO_ROOT / "gesture_library" / "gestures.json"
    # When true, only gestures whose linguistic_validation.status == "verified" may run.
    require_validated_gestures: bool = False

    # --- Motion safety limits (MUST mirror esp32/include/config.h) ---------
    max_frames: int = 12
    min_move_ms: int = 150
    max_move_ms: int = 5000
    max_hold_ms: int = 5000
    max_total_ms: int = 20000
    # Fastest allowed travel: a full 0->100 % sweep must take at least this long.
    # MG995R: ~0.2 s/60 deg unloaded and ~10 kg.cm - slow moves protect printed fingers.
    min_ms_per_full_travel: int = 500
    actuator_count: int = 5  # thumb, index, middle, ring, little (5 x MG995R)
    return_to_rest_ms: int = 800

    # --- AI / LLM ----------------------------------------------------------
    llm_enabled: bool = False
    llm_model: str = "claude-opus-5-5"
    llm_effort: str = "low"
    llm_timeout_s: float = 20.0
    llm_confidence_threshold: float = 0.75
    # A sentence may become several signs; more than this is rejected as too long.
    max_signs_per_message: int = 4
    # ANTHROPIC_API_KEY (or an `ant auth login` profile) is read by the SDK itself.

    # --- ESP32 device ------------------------------------------------------
    device_mode: DeviceMode = DeviceMode.SIMULATED
    device_base_url: str = "http://bionic-hand.local"
    device_token: SecretStr = Field(default=SecretStr(""))
    device_http_timeout_s: float = 3.0
    device_poll_interval_s: float = 0.2
    # Extra time allowed beyond a gesture's planned duration before we e-stop it.
    device_completion_margin_s: float = 3.0
    device_send_retries: int = 2
    # Simulated device: 1.0 = real time, 0 = instantaneous (tests).
    sim_time_scale: float = 1.0

    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    return Settings()
