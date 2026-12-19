# AI-Powered Bionic Robotic Hand (5-DoF Right-Hand Sign Platform)

Live Console: **[ai-bionic-hand.vercel.app](https://ai-bionic-hand.vercel.app)**  
Repository: **[github.com/YousefSorour/AI-Bionic-Robotic-Hand](https://github.com/YousefSorour/AI-Bionic-Robotic-Hand)**

An end-to-end robotics, embedded firmware, computer-vision, and AI sign-language translation platform controlling a **5-finger right-hand bionic arm** (`ESP32 + PCA9685 + 5× MG995R servos`). Type or speak in **Arabic (Egyptian colloquial & MSA)** or **English**, mirror handshapes live through your webcam, compose multi-sign sequences, or trigger Telegram commands — backed by deterministic 3-state finger kinematics and hardware safety interlocks.

---

## System Architecture

```text
┌───────────────────────── Web & Mobile Inputs ─────────────────────────┐
│ • Next.js Console (Text + Voice-to-Sign + Sequence Builder + 3D R3F)  │
│ • Webcam Vision (MediaPipe Tasks Vision v1.5.0 21-pt HandLandmarker)  │
│ • Telegram Bot (python-telegram-bot v22 -> FastAPI)                   │
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌────────────────── AI & Deterministic Safety Pipeline ─────────────────┐
│ 1. Normalization (Arabic diacritics/Alef/numerals + EN normalization)   │
│ 2. Closed-Vocabulary Rules (23 intents) + Optional Free-Tier LLM      │
│    (Gemini / Groq / OpenAI / Anthropic) outputting intent_ids ONLY    │
│ 3. Speed & Bounds Limiter (150–5000ms frames, >=500ms sweep, 5 DoF)   │
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌──────────────────── Cloud Relay & Hardware Bridge ────────────────────┐
│ • Vercel API (/api/v1/*) <-> Supabase Edge KV (hand-kv)               │
│ • Local LAN HTTP (http://bionic-hand.local) & SoftAP Portal (192.168.4.1)
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌────────────────────── ESP32 Embedded Controller ──────────────────────┐
│ • 100 Hz FreeRTOS Smoothstep Interpolation + Watchdog + E-Stop        │
│ • PCA9685 I2C (0x40, 50 Hz, SDA GPIO 19, SCL GPIO 18) -> 5× MG995R    │
└───────────────────────────────────────────────────────────────────────┘
```

---

## Discrete 3-Level Finger Kinematics (`0% / 50% / 100%`)

To match mechanical tendon repeatability and servo resolution cleanly, every predefined sign in [`gesture_library/gestures.json`](gesture_library/gestures.json), camera tracker pose, and LLM intent mapping operates strictly in **three discrete flexion levels per finger**:

| Web / API State | Flexion Value | Physical Meaning | Servo Action |
|---|---:|---|---|
| **Full Open (Rest)** | `0%` | Finger extended | Moves to calibrated `openAngles[ch]` (`180°` / `170°`) |
| **Half Open** | `50%` | Finger half-curved | Midpoint between `openAngles[ch]` and `closedAngles[ch]` |
| **Full Closed (Fist)** | `100%` | Finger fully flexed | Moves to calibrated `closedAngles[ch]` (`30°–70°`) |

Most gestures use pure **binary states (`0%` open / `100%` closed)**, with `50%` reserved cleanly for `HALF_CLAW`, `OK_SIGN`, and `PINCH_SMALL`.

---

## Hardware Wiring & Servo Calibration

### Pinout & Power
- **Microcontroller:** Classic ESP32-WROOM-32 (`ESP32-D0WD-V3`, DevKit) — also supports `ESP32-C3` via build flags.
- **I2C to PCA9685 (`0x40`, 50 Hz):**
  - `SDA` → `GPIO 19` (`GPIO 6` on ESP32-C3)
  - `SCL` → `GPIO 18` (`GPIO 7` on ESP32-C3)
  - `VCC` → `3.3V` logic
- **Hardware E-Stop:** On-board `BOOT` button (`GPIO 0`, active `LOW`, `30 ms` debounce).
- **Power:** LM2596 5V regulated supply for ESP32 + separate high-current 5–6V bus for the 5× MG995R servos with a **shared common ground**.

### Calibrated Arduino Uno / PCA9685 Channel Mapping
Derived directly from calibrated Arduino Uno measurements (`SERVOMIN = 120`, `SERVOMAX = 600` 12-bit PCA9685 ticks at `50 Hz`, driven directly via `pwm.setPWM(channel, 0, ticks)`):

| Logical Index | Finger | Arabic | PCA9685 Channel | Open Angle (`0%`) | Closed Angle (`100%`) |
|---:|---|---|---|---:|---:|
| `0` | Thumb | الإبهام | `CH0` | `180°` | `50°` |
| `1` | Index | السبابة | `CH4` | `180°` | `40°` |
| `2` | Middle | الوسطى | `CH3` | `180°` | `55°` |
| `3` | Ring | البنصر | `CH2` | `170°` | `30°` |
| `4` | Little | الخنصر | `CH1` | `180°` | `70°` |

Defined in [`esp32/include/config.h`](esp32/include/config.h) and [`arduino/AI_Bionic_Hand/config.h`](arduino/AI_Bionic_Hand/config.h).

---

## Key Features & Modules

### 1. Next.js WebGL Console (`web/`)
- **Interactive 3D Kinematics Viewport ([`RoboticArmCanvas.tsx`](web/src/components/RoboticArmCanvas.tsx)):** Split-screen 3D articulated 15-phalanx robotic right hand (`@react-three/fiber`, `@react-three/drei`, `three`), damped 60fps animation, cached `ContactShadows`, technical floor grid, studio lighting, interactive blueprint spotlight, and Clinical Light / Dark modes (`67%` default layout scale).
- **Translated Sign Meaning Card ([`SignMeaningBox.tsx`](web/src/components/SignMeaningBox.tsx)):**
  - Bilingual Arabic/English phrase translation & quick-phrase triggers.
  - **Voice-to-Sign:** Built-in browser `SpeechRecognition` mic (`ar-EG` Egyptian Arabic & `en-US` English) with live transcription into the actuator pipeline.
  - Direct **18 Right-Hand Handshape Triggers**.
- **Right-Hand Sequence Builder ([`SequenceBuilder.tsx`](web/src/components/SequenceBuilder.tsx)):** Chain up to `12` right-hand gestures or captured joint poses (`<= 20s` total duration), configure `hold_ms`, reorder steps, save sequences in `localStorage`, preview in 3D, and execute sequentially on hardware via `/api/v1/pose`.
- **Camera-to-Hand & Live Sign Recognition ([`CameraSignTracker.tsx`](web/src/components/CameraSignTracker.tsx)):**
  - Uses `@mediapipe/tasks-vision@1.5.0` `HandLandmarker` (`WASM 1.5.0` with automatic `GPU` → `CPU` delegate fallback and `4:3` aspect-aligned overlay).
  - Computes per-finger 2D bone bend and thumb-across-palm ratios, snaps poses to **`0 / 50 / 100%`** (or **`0 / 100%`** binary mode), mirrors to the 3D hand in real time, classifies active right-hand signs, and supports optional throttled hardware streaming (`HW SYNC`) to the ESP32.
- **Individual Finger Testbench ([`FingerTester.tsx`](web/src/components/FingerTester.tsx)):** Test each servo channel (`CH0`–`CH4`) independently (`ISOLATE: ON/OFF`), inspect calibrated angles, trigger `Open`, `Half`, `Close`, or timed `Sweep` tests.
- **Telemetry & Specifications ([`CapabilitiesBento.tsx`](web/src/components/CapabilitiesBento.tsx), [`SpecsFooter.tsx`](web/src/components/SpecsFooter.tsx)):** Real-time joint telemetry, multi-frame custom pose timing (`MOVE (MS)` / `HOLD (MS)`), live execution log, hardware health (`driver_ok`, `calibrated`, `wifi_rssi`, firmware), and project/hardware documentation.

### 2. AI Translation & LLM Configuration (`web/src/lib/ai-agent.ts` & `backend/`)
The AI pipeline **never outputs raw motor commands**. Both the deterministic matcher and optional LLM return only closed-catalogue `intent_ids`, which `gesture-engine` translates into pre-validated keyframes:
- **Stage 1 — Text Normalization & Longest-Match Rules:** Strips Arabic diacritics, normalizes Alef/Yeh/Teh-Marbuta and Arabic-Hindi numerals, matches multi-word Arabic (including Egyptian dialect) and English phrases across `23` intents (`18` right-hand shapes, up to `4` sequential signs per phrase), and blocks negations (`مش`, `لا`, `not`...) or questions (`?`, `؟`, `هل`).
- **Stage 2 — Optional Free-Tier LLM Classifier:**
  - Supported providers (configured via Vercel/backend env vars):
    - `GEMINI_API_KEY` → `gemini-2.5-flash` (Google AI Studio free tier)
    - `GROQ_API_KEY` → `llama-3.3-70b-versatile` (Groq free tier)
    - `OPENAI_API_KEY` → `gpt-4o-mini`
    - `ANTHROPIC_API_KEY` (+ `LLM_ENABLED=true`) → `claude-opus-5-5`
  - **System prompt enforces:** fixed `intent_ids` catalogue selection only, discrete 3-level right-hand constraint awareness (`0% / 50% / 100%`), empty output for negations/questions/unrelated text, and `<message>` prompt-injection isolation.
- **Shared Python Backend Mode:** Setting `BACKEND_URL` and `BACKEND_API_KEY` routes `/api/v1/messages` to the Python FastAPI service (`backend/app/main.py`) so Web and Telegram share one backend.

> **Important Sign-Language Notice:** All `18` handshapes and `23` intent mappings in [`gesture_library/gestures.json`](gesture_library/gestures.json) remain marked `linguistic_validation: "unverified"` candidate mappings until formally reviewed and verified by a qualified Egyptian Sign Language (ESL) signer.

### 3. Portable ESP32 Wi-Fi Captive Portal (`esp32/` & `arduino/`)
- If saved Wi-Fi fails after `3` connection attempts, the ESP32 starts a SoftAP hotspot (`BionicHand-Setup`) serving a matching CAD-styled setup portal at **`http://192.168.4.1/wifi`**.
- Scan 2.4 GHz SSIDs, enter Wi-Fi credentials, verify/update the Vercel cloud URL (`https://ai-bionic-hand.vercel.app`) and device token, and auto-redirect straight back to the cloud console once online.
- **Serial Console (`115200 baud`):** `help`, `status`, `pct <0-100>`, `pose <t> <i> <m> <r> <l>`, `cal <a> <us>`, `relax`, `stop`, `reset`, `wifi [portal|clear]`.

---

## Quick Start

### Web Console (Next.js)
```powershell
cd web
npm install
npm test          # runs sync check & backend-client unit tests
npm run dev       # starts http://localhost:3000
```

### Firmware Flashing
- **Arduino IDE:** Open [`arduino/AI_Bionic_Hand/AI_Bionic_Hand.ino`](arduino/AI_Bionic_Hand/AI_Bionic_Hand.ino), create `secrets.h` from [`arduino/AI_Bionic_Hand/secrets.example.h`](arduino/AI_Bionic_Hand/secrets.example.h), select **ESP32 Dev Module**, and upload.
- **PlatformIO:** Copy [`esp32/include/secrets.example.h`](esp32/include/secrets.example.h) to `esp32/include/secrets.h`, fill in tokens/Wi-Fi fallback, and run `pio run -t upload`.

### Python Backend & Telegram Bot (Optional Shared Server)
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r telegram_bot\requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe tools\try_ai.py
```

---

## Environment Variables (`web/` & Vercel)

| Variable | Required | Purpose |
|---|---:|---|
| `DEVICE_TOKEN` | Yes | Shared secret authenticated in `X-Device-Token` by ESP32 |
| `SUPABASE_KV_URL` / `SUPABASE_KV_SECRET` | Recommended | Persistent Supabase Edge KV (`hand-kv`) queue & telemetry sync across serverless instances |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | Optional | Alternative KV store for Vercel state |
| `CONTROL_PASSCODE` / `REQUIRE_CONTROL_PASSCODE` | Optional | Passcode gate (`>= 8` chars) protecting web control endpoints |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Optional | Enables Stage-2 LLM translation for open-ended phrases |
| `LLM_MODEL` / `LLM_PROVIDER` / `LLM_ENABLED` | Optional | Overrides default LLM model/provider (`false` disables LLM) |
| `BACKEND_URL` / `BACKEND_API_KEY` | Optional | Forwards `/api/v1/messages` to the FastAPI backend over HTTPS |

---

## Repository Structure

| Path | Description |
|---|---|
| `web/` | Next.js 15 App Router frontend, Three.js 3D viewport, Voice-to-Sign, Sequence Builder, MediaPipe Camera Tracker, and `/api/v1/*` routes |
| `esp32/` | PlatformIO C++ firmware (100 Hz FreeRTOS control loop, PCA9685 tick driver, SoftAP portal, Supabase/Vercel polling) |
| `arduino/AI_Bionic_Hand/` | Arduino IDE mirror of the ESP32 firmware for zero-friction compilation & flashing |
| `gesture_library/` | Single source of truth (`gestures.json`) for right-hand `0/50/100%` postures and Arabic/English intents |
| `backend/` | Python FastAPI service, Anthropic Claude structured intent classifier, and backend test suite |
| `telegram_bot/` | `python-telegram-bot` v22 interface restricted to `ALLOWED_TELEGRAM_USER_IDS` |
| `ai_eval/` | Labelled evaluation dataset (`dataset.jsonl`) and safety/accuracy benchmark runner |
| `docs/` | Detailed engineering guides ([SETUP_GUIDE](docs/SETUP_GUIDE.md), [HARDWARE_GUIDE](docs/HARDWARE_GUIDE.md), [AI_PIPELINE](docs/AI_PIPELINE.md), [GESTURE_MAPPING](docs/GESTURE_MAPPING.md), [COMMUNICATION_PROTOCOL](docs/COMMUNICATION_PROTOCOL.md), [SYSTEM_ARCHITECTURE](docs/SYSTEM_ARCHITECTURE.md), [TESTING](docs/TESTING.md)) |

---

## Team & License
Built and maintained by **Yousef Mohamed Sorour** and **Ali Sakr**.

- **Security:** Never commit `.env`, `secrets.h`, API keys, or `DEVICE_TOKEN`. Always test physical changes with hands clear and the hardware E-Stop (`GPIO 0`) accessible.
