"""FastAPI entry point.

Run (from the backend/ folder):  uvicorn app.main:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.routes import router
from app.config import Settings, get_settings
from app.container import Container, build_container


def create_app(settings: Settings | None = None, container: Container | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.container = container or build_container(settings)
        yield
        await app.state.container.device.aclose()

    app = FastAPI(title="AI Bionic Hand Backend", version="0.1.0", lifespan=lifespan)
    app.include_router(router)

    @app.get("/health")
    async def health() -> dict:
        c: Container = app.state.container
        return {
            "status": "ok",
            "device_mode": "simulated" if c.device.simulated else "http",
            "llm_enabled": c.agent.llm is not None,
            "gestures": len(c.engine.gestures),
        }

    return app


app = create_app()
