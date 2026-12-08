# AI-Powered Bionic Robotic Hand

A Telegram message (e.g. **"السلام عليكم"**) is interpreted by an AI pipeline, mapped to
a pre-validated handshape from a gesture library, and performed by a 3-servo robotic
hand driven by an ESP32.

```
Telegram → bot → FastAPI backend → AI agent (meaning) → gesture engine (movement) → ESP32 → servos
```

> **Project status (Phase 1–4 software):** backend, bot and firmware are written and pass
> their tests **in simulation**. Nothing has run on physical hardware yet. All gesture
> meanings are **linguistically unverified**. See [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).

## Quick start (no hardware needed)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r telegram_bot\requirements.txt
Copy-Item .env.example .env          # set BACKEND_API_KEY (and TELEGRAM_BOT_TOKEN for the bot)
cd backend; ..\.venv\Scripts\python.exe -m pytest -q          # run tests
..\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000   # backend, simulated hand
```
In a second terminal: `.\.venv\Scripts\python.exe -m telegram_bot.bot`

## Repository layout

| Path | What |
|---|---|
| `backend/` | FastAPI app: AI pipeline, gesture engine, orchestrator, device clients, tests |
| `telegram_bot/` | Telegram interface (python-telegram-bot v22) |
| `esp32/` | PlatformIO firmware (Arduino framework) |
| `gesture_library/` | `gestures.json`: actuators, handshapes, meanings, phrases |
| `tools/mock_esp32.py` | Fake ESP32 over HTTP, for testing without hardware |
| `docs/` | Architecture, hardware/wiring, protocol, gesture mapping, testing, plan, progress log |

## Read these first
1. [docs/HARDWARE_GUIDE.md](docs/HARDWARE_GUIDE.md): **before wiring anything**
2. [docs/GESTURE_MAPPING.md](docs/GESTURE_MAPPING.md): what 3 servos can and cannot do
3. [docs/TESTING.md](docs/TESTING.md): every command to run, with expected output
4. [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) and [docs/COMMUNICATION_PROTOCOL.md](docs/COMMUNICATION_PROTOCOL.md)

## Secrets
Real values live only in `.env` (repo root) and `esp32/include/secrets.h`; both are git-ignored.
Never commit tokens, API keys, or Wi-Fi passwords.
