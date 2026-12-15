# AI-Powered Bionic Robotic Hand

Send a Telegram message like **"السلام عليكم، بحبك"**. An AI pipeline works out what you
mean, turns it into a sequence of sign-language handshapes from a curated library, and a
five-finger robotic hand (ESP32 + 5 × MG995R servos) performs them one after another.

```
Telegram ─► bot ─► FastAPI backend ─► AI (what is meant?) ─► gesture library (which handshape?) ─► ESP32 ─► 5 servos
   ▲                                                                                                    │
   └──────────────────────────── "✅ تم تنفيذ: تحية، بحبك" ◄── completion confirmed by the hand ◄──────┘
```

## What the AI does

- **Understands Arabic (including Egyptian dialect) and English.** It normalises spelling
  variants, matches a phrase dictionary, and, for free-form text, asks Claude to choose meanings from a closed list.
- **Turns a sentence into several signs**, in order (up to 4 per message).
- **Refuses rather than guesses.** Negations ("مش كويس"), questions, unrelated text, and low-confidence
  guesses do not move the hand, and the user is told why.
- **Never controls motors directly.** The AI only outputs meaning IDs. Finger positions come from a
  validated library and are checked again by the backend and by the ESP32.
- **Is measured:** a labelled dataset scores accuracy and counts "dangerous" mistakes (currently 0).

Details: **[docs/AI_PIPELINE.md](docs/AI_PIPELINE.md)**

## Start here

**→ [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md)**: step by step from `git clone` to a signing hand:
Python setup, `.env` secrets, creating the Telegram bot with BotFather, running everything with a
simulated hand, flashing the ESP32, connecting it over Wi-Fi, calibrating the fingers, and troubleshooting.

60-second version (no hardware needed):
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r telegram_bot\requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe tools\try_ai.py          # type Arabic/English, see which signs it picks
```

## Project status

| Part | Status |
|---|---|
| AI pipeline (rules + optional Claude), sentence → sign sequence | ✅ tested in simulation (107 backend tests); LLM tier tested with a fake client only |
| Telegram bot | ✅ unit-tested; run against real Telegram by the team |
| Backend ↔ ESP32 protocol | ✅ tested against a mock ESP32 over real HTTP |
| ESP32 firmware (5 fingers, MG995R) | ✅ compiles; **not yet run on the physical hand** |
| Finger calibration | ⬜ needs the assembled hand |
| Sign-language validity | ⚠️ **every sign is unverified** until an Egyptian Sign Language signer checks it |

## Repository layout

| Path | What |
|---|---|
| `backend/app/services/` | **The AI**: `text_interpreter`, `intent_extractor` (rules), `llm_classifier` (Claude), `sign_translator`, `ai_agent`; plus `gesture_engine` and `orchestrator` |
| `gesture_library/gestures.json` | Meanings, trigger phrases, and finger keyframes: the single source of truth |
| `ai_eval/` | Labelled dataset + accuracy/safety evaluation |
| `tools/try_ai.py` | Interactive console to test the AI |
| `tools/mock_esp32.py` | Fake ESP32 over HTTP, for testing without hardware |
| `telegram_bot/` | Telegram interface (python-telegram-bot v22) |
| `esp32/` | PlatformIO firmware (Arduino framework, PCA9685 driver) |
| `docs/` | Setup, AI, hardware/wiring, gesture mapping, protocol, architecture, testing, plan, progress log |

## Documentation

| Doc | Read it when |
|---|---|
| [SETUP_GUIDE](docs/SETUP_GUIDE.md) | Setting up from scratch |
| [AI_PIPELINE](docs/AI_PIPELINE.md) | Working on understanding, vocabulary, the LLM, evaluation |
| [HARDWARE_GUIDE](docs/HARDWARE_GUIDE.md) | **Before wiring anything**: power budget for 5 × MG995R, wiring, bring-up |
| [GESTURE_MAPPING](docs/GESTURE_MAPPING.md) | What five fingers can and cannot express |
| [COMMUNICATION_PROTOCOL](docs/COMMUNICATION_PROTOCOL.md) | Backend ↔ ESP32 HTTP API |
| [SYSTEM_ARCHITECTURE](docs/SYSTEM_ARCHITECTURE.md) | How the pieces fit and why |
| [TESTING](docs/TESTING.md) | Test commands and the integration checklist |

## Safety and secrets

- Real secrets live only in `.env` and `esp32/include/secrets.h`, both git-ignored. Never commit tokens, API keys, or Wi-Fi passwords.
- Only Telegram users in `ALLOWED_TELEGRAM_USER_IDS` can move the hand.
- Emergency stop: the ESP32 **BOOT** button, `/stop` in Telegram, or the servo power switch.
