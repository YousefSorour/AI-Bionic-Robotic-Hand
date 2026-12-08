"""Run a fake ESP32 on http://127.0.0.1:8081 that speaks the real device protocol.

Usage (repo root):  .venv/Scripts/python tools/mock_esp32.py [--port 8081] [--time-scale 1.0]
Then in .env:       DEVICE_MODE=http  DEVICE_BASE_URL=http://127.0.0.1:8081  DEVICE_TOKEN=<same token>
The token is read from DEVICE_TOKEN in .env, exactly like the backend.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import uvicorn  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.device.mock_server import create_mock_device_app  # noqa: E402
from app.device.simulated import SimulatedDevice  # noqa: E402
from app.services.gesture_engine import GestureEngine, MotionLimits  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=8081)
    parser.add_argument("--time-scale", type=float, default=1.0, help="1.0 = real time, 0 = instant")
    args = parser.parse_args()

    settings = get_settings()
    token = settings.device_token.get_secret_value()
    if not token:
        sys.exit("Set DEVICE_TOKEN in .env first (the backend must use the same value).")
    limits = MotionLimits.from_settings(settings)
    engine = GestureEngine.from_file(settings.gesture_library_path, limits)
    device = SimulatedDevice(limits, engine.rest_list, time_scale=args.time_scale)
    uvicorn.run(create_mock_device_app(device, token), host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
