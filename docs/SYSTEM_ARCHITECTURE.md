# System Architecture

## 1. Overview

```
┌────────────┐  text   ┌──────────────┐ HTTP+API key ┌──────────────────────────────────────────┐
│  Telegram  │────────►│ Telegram bot │─────────────►│              FastAPI backend             │
│   user     │◄────────│ (interface)  │◄─────────────│                                          │
└────────────┘ Arabic  └──────────────┘   result     │  AI Agent (probabilistic: WHAT is meant) │
               reply                                 │   1 Text Interpreter   (normalise)       │
                                                     │   2 Intent Extractor   (rules → LLM)     │
                                                     │   3 Sign Translator    (intent → gesture)│
                                                     │  ─────────── IDs only below ──────────── │
                                                     │  Gesture Engine (deterministic: HOW)     │
                                                     │   library → keyframes → safety checks    │
                                                     │  Orchestrator (idempotency, lock, poll)  │
                                                     └───────────────┬──────────────────────────┘
                                                        HTTP + token │ protocol v1
                                                     ┌───────────────▼──────────────────────────┐
                                                     │ ESP32 firmware                           │
                                                     │  HTTP API → validate again → controller  │
                                                     │  control task 100 Hz: motion, e-stop btn │
                                                     │  PCA9685 → 5 × MG995R → tendons → fingers│
                                                     └──────────────────────────────────────────┘
```

## 2. The core safety principle: three trust layers

| Layer | Decides | Can it move a servo to an arbitrary angle? |
|---|---|---|
| LLM | which **intent ID** (closed enum) the text means | **No.** It never sees or outputs positions |
| Gesture library + engine | which **pre-written keyframes** represent that intent | Only library values, checked against limits at startup and per command |
| Firmware | how percent maps to a **calibrated pulse** | Clamps to per-servo hard limits; independently re-validates speed, timing, and ranges |

A prompt injection, an LLM hallucination, or a malformed request can at worst pick a
different **pre-validated** gesture, or be rejected. Each layer is safe even if the layer
above it misbehaves.

## 3. Components

| Path | Responsibility |
|---|---|
| `telegram_bot/` | Receives messages, enforces the user allowlist, shows progress, renders Arabic replies. No AI or hardware logic. |
| `backend/app/services/text_interpreter.py` | Arabic normalisation: diacritics, alef/yaa/taa-marbuta variants, tatweel, Arabic-Indic digits |
| `backend/app/services/intent_extractor.py` | Whole-word phrase matching with a coverage-based confidence |
| `backend/app/services/llm_classifier.py` | Optional Claude call with a JSON schema whose `intent_id` is an enum of library intents |
| `backend/app/services/sign_translator.py` | intent → gesture (or a "recognised but not performable" reason) |
| `backend/app/services/ai_agent.py` | Runs stages 1–3; rules first, LLM only when rules are not confident |
| `backend/app/services/gesture_engine.py` | Loads and cross-checks `gestures.json`, builds and validates device commands |
| `backend/app/services/orchestrator.py` | Idempotency cache, one-gesture-at-a-time lock, health check, send, poll, timeout e-stop |
| `backend/app/device/` | `SimulatedDevice` (no hardware), `HttpDeviceClient` (real ESP32), `mock_server` (fake ESP32 over HTTP) |
| `esp32/src/` | Firmware modules: `hand_controller` (state + mutex), `motion_controller` (easing), `servo_output` (PCA9685/GPIO), `command_validator`, `http_api`, `wifi_manager`, `serial_console` (calibration) |
| `gesture_library/gestures.json` | Single source of truth for actuators, gestures, intents and phrases |

## 4. AI pipeline design decisions

- **Rules first.** Exact or near-exact phrases ("السلام عليكم") are answered without an
  API call: instant, free, offline, and deterministic. Confidence is
  `0.5 + 0.5 × (fraction of the message covered by matched phrases)`, so a keyword
  buried in a sentence ("انا مش كويس", "I'm not good") does **not** trigger a gesture.
- **LLM second (optional).** It handles dialect and free-form phrasing ("ازيك يا صاحبي
  عامل ايه"). It uses structured outputs with a closed enum, `effort: low`, and
  server-side refusal fallback. Every failure mode (auth, network, refusal, truncation,
  malformed JSON, out-of-catalogue ID, low confidence) results in **no movement**.
- **Thresholds.** Execute only at confidence ≥ 0.75. LLM self-reported confidence is
  not well calibrated, so treat it as a coarse filter. We should measure it on a
  labelled test set of real team messages (Phase 6).
- **Sentences become sign sequences** (up to `MAX_SIGNS_PER_MESSAGE`, default 4), in the
  order the meanings appear. Unperformable meanings are kept and reported as skipped. This is
  sign-supported Arabic, not ESL grammar: real sign-language word order differs from Arabic text.
- **Negation/question guard.** The rules tier never signs a message containing a negator or a
  question mark (it would sign "مش كويس" as a thumbs-up). It defers to the LLM or refuses.
- **Model.** Default `claude-opus-5-5`, set via `LLM_MODEL`. For this narrow
  classification task a smaller model such as `claude-haiku-5-5` is much cheaper and
  may be sufficient. Switching is a team decision, best made after measuring accuracy
  on the test set.

## 5. Concurrency model

- **Backend:** a single asyncio event loop. An `asyncio.Lock` allows one gesture at a time;
  a second request gets `busy` immediately rather than being queued (queued gestures
  would surprise people standing near the hand).
- **Firmware:** the `control` FreeRTOS task (core 1, priority 2, every 10 ms) runs motion
  interpolation, the e-stop button and the watchdog. `loop()` runs Wi-Fi, HTTP and serial.
  `WebServer` handles clients synchronously and can block `loop()` for seconds on a slow
  client, so safety-critical work must not live there. All shared state is inside
  `HandController`, behind one mutex.

## 6. Deliberate deviations from the suggested structure

- `backend/app/services/*` uses flat modules instead of one folder per service; each
  module is a single file. Split them when they grow.
- `backend/app/device/` was added as a separate package because device access is a
  boundary with two interchangeable implementations.
- The wire format uses **flexion percent**, not raw servo angles, so the gesture library
  stays independent of calibration and of which servo model is installed.
