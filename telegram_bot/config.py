from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[1]


class BotSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", env_file_encoding="utf-8", extra="ignore")

    telegram_bot_token: SecretStr
    backend_url: str = "http://127.0.0.1:8000"
    backend_api_key: SecretStr
    # Must exceed the backend's worst case: LLM (~20 s) + up to MAX_SIGNS_PER_MESSAGE (4)
    # signs x (device checks/sends + gesture + return-to-rest + margin).
    backend_timeout_s: float = 150.0
    # Comma-separated Telegram numeric user IDs. EMPTY = nobody may control the hand.
    allowed_telegram_user_ids: str = ""
    log_level: str = "INFO"

    @property
    def allowed_ids(self) -> frozenset[int]:
        return frozenset(int(x) for x in self.allowed_telegram_user_ids.replace(" ", "").split(",") if x)


@lru_cache
def get_bot_settings() -> BotSettings:
    return BotSettings()
