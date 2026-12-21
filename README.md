# AI-Powered Bionic Robotic Hand

**Gesture control through text, voice, and real-time camera tracking**  
Live Console: **[ai-bionic-hand.vercel.app](https://ai-bionic-hand.vercel.app)** · Repository: **[github.com/YousefSorour/AI-Bionic-Robotic-Hand](https://github.com/YousefSorour/AI-Bionic-Robotic-Hand)**

---

## 1. Project Overview

### 1.1 Project Introduction & Problem Definition
Human-robot interaction and assistive sign-language communication require intuitive interfaces capable of translating natural human intent into safe, accurate physical motion. Manual per-servo control is slow and error-prone, while unconstrained AI outputs risk mechanical damage to tendon-driven 3D-printed mechanisms.

The **AI-Powered Bionic Robotic Hand** is an intelligent robotic system designed to simulate human hand movements using **artificial intelligence, computer vision, and embedded systems**. The project develops a **five-finger robotic right hand** (`InMoov`-based 3D-printed assembly) capable of performing distinct hand gestures from **Arabic and English text commands**, **voice instructions**, and **real-time camera hand tracking**, translating recognized commands into safe physical servo movements via an **ESP32 microcontroller** and **PCA9685 PWM driver**.

### 1.2 Project Objectives
- Design and implement a five-finger robotic hand (right-hand 5-DoF tendon mechanism).
- Enable gesture control through bilingual text and voice commands.
- Implement real-time hand tracking and steady-hold sign capture using computer vision.
- Translate recognized commands into deterministic robotic hand movements (`0% / 50% / 100%`).
- Provide an interactive web interface with real-time 3D hand visualization.
- Support both Arabic (including Egyptian dialect) and English user inputs.
- Ensure safe and controlled movement of the robotic fingers via hardware limits, speed bounds, and E-Stop.

### 1.3 Technologies Used
| Domain | Stack |
|---|---|
| **Artificial Intelligence** | Bilingual intent recognition, rule normalization, closed-catalogue LLM classification (Gemini / Groq / OpenAI / Anthropic Claude) |
| **Computer Vision** | `@mediapipe/tasks-vision@1.5.0` `GestureRecognizer` (3D `worldLandmarks` + neural gesture classifier + steady-hold capture) |
| **Embedded Systems** | ESP32 30-Pin microcontroller (FreeRTOS 100 Hz interpolation loop, watchdog, NVS & Open SoftAP Captive Portal) |
| **Robotics & Actuation** | 5× MG995 / MG995R hobby servos + PCA9685 16-Channel I2C PWM Driver (`50 Hz`, `0x40`) |
| **Web Development** | Next.js 15 App Router, React 19, TypeScript |
| **3D Visualization** | Three.js, `@react-three/fiber`, `@react-three/drei` (15 articulated phalanges, 60 FPS damped preview) |
| **Backend Development** | Python FastAPI (`backend/`), `python-telegram-bot` v22 (`telegram_bot/`), safety evaluation harness (`ai_eval/`) |
| **Communication** | Wi-Fi (STA + open SoftAP `BionicHand-Setup`), HTTPS REST `/api/v1/*`, Supabase Edge KV (`hand-kv`) |

### 1.4 System Operation & Architecture

```text
Text / Voice / Camera  ──▶  Gesture Identified  ──▶  Finger Positions [T, I, M, R, L]
         ──▶  Cloud / LAN Relay (/api/v1/*)  ──▶  ESP32  ──▶  PCA9685 Driver (0x40)  ──▶  Servo Motors
```

```text
┌───────────────────────── Web & Mobile Inputs ─────────────────────────┐
│ • Next.js Console (Text + Voice-to-Sign + Sequence Builder + 3D R3F)  │
│ • Webcam Vision (MediaPipe v1.5.0 GestureRecognizer · 3D Landmarks)   │
│ • Telegram Bot (python-telegram-bot v22 -> FastAPI)                   │
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌────────────────── AI & Deterministic Safety Pipeline ─────────────────┐
│ 1. Normalization (Arabic diacritics/Alef/numerals + EN normalization)   │
│ 2. Closed-Vocabulary Rules (23 intents) + Optional Free-Tier LLM      │
│    outputting fixed intent_ids ONLY (0% open / 50% half / 100% fist)  │
│ 3. Speed & Bounds Limiter (150–5000ms frames, >=500ms sweep, 5 DoF)   │
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌──────────────────── Cloud Relay & Hardware Bridge ────────────────────┐
│ • Vercel / Localhost API (/api/v1/*) <-> Supabase Edge KV (hand-kv)   │
│ • Local LAN HTTP (http://bionic-hand.local) & Open SoftAP (192.168.4.1)
└───────────────────────────────┬───────────────────────────────────────┘
                                ▼
┌────────────────────── ESP32 Embedded Controller ──────────────────────┐
│ • 100 Hz FreeRTOS Smoothstep Interpolation + Watchdog + E-Stop        │
│ • PCA9685 I2C (0x40, 50 Hz, SDA GPIO 19, SCL GPIO 18) -> 5× MG995     │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 2. Hardware Components & Wiring

### Bill of Materials (33 Purchased Pieces)

| No. | Component Name | Specifications | Qty |
|---:|---|---|---:|
| 1 | **MG995 Servo Motor** | Tower Pro, 180°, Full Metal Gear | 3 |
| 2 | **MG995 Servo Motor** | 180°, 10KG, Full Metal Copper | 2 |
| 3 | **SG90 Micro Servo Motor** | 180° (auxiliary / spares) | 3 |
| 4 | **ESP32 Development Board** | WiFi & Bluetooth, 30-Pin, CP2102, Type-C USB | 1 |
| 5 | **Servo Motor Driver** | PCA9685, 16 Channel | 1 |
| 6 | **Jumper Wires** | 20 cm, Male to Male | 10 |
| 7 | **Jumper Wires** | 20 cm, Male to Female | 10 |
| 8 | **LM2596S DC-DC Converter** | 3A Step-Down Module (Buck Converter) | 1 |
| 9 | **Rechargeable Battery Pack** | 12V, 3S1P, 1800mAh Li-ion | 1 |
| 10 | **Female DC Power Socket Jack** | Prewired | 1 |
| | **Total Purchased Components** | | **33 Pieces** |

### Pinout & Calibrated Right-Hand Channel Mapping
- **ESP32 ↔ PCA9685 I2C (`0x40`, 50 Hz):**
  - `GPIO 18` → `SCL`
  - `GPIO 19` → `SDA`
  - `3V3` → `VCC` (logic power, separate from servo `V+` rail)
  - `GND` → Common Ground shared with battery, buck converter, and PCA9685
- **Hardware E-Stop / Wi-Fi Reset (`GPIO 0` BOOT):** Short press triggers immediate E-Stop; holding `≥ 3s` clears saved Wi-Fi and opens the `BionicHand-Setup` portal.

Derived from tested Arduino Uno calibration (`SERVOMIN = 120`, `SERVOMAX = 600` 12-bit PCA9685 ticks at `50 Hz`):

| Right-Hand Order | Finger | Arabic | PCA9685 Channel | Open (`0%`) | Closed (`100%`) |
|---:|---|---|---|---:|---:|
| `0` | Thumb | الإبهام | `CH0` | `180°` | `50°` |
| `1` | Index | السبابة | `CH4` | `180°` | `40°` |
| `2` | Middle | الوسطى | `CH3` | `180°` | `55°` |
| `3` | Ring | البنصر | `CH2` | `170°` | `30°` |
| `4` | Little | الخنصر | `CH1` | `180°` | `70°` |

---

## 3. Discrete Kinematics, Vision & Firmware Features

### Discrete 3-Level Finger Kinematics (`0% / 50% / 100%`)
Every predefined sign in [`gesture_library/gestures.json`](gesture_library/gestures.json), camera tracker pose, and LLM intent operates strictly in **three discrete flexion levels per finger**:
- **`0%` Full Open (Rest):** Extended to `openAngles[ch]` (`180°` / `170°`)
- **`50%` Half Open:** Midpoint between open and closed limits (used for `OK_SIGN`, `PINCH_SMALL`, `HALF_CLAW`, `NUMBER_SIX_RH`, `NUMBER_SEVEN_RH`, `NUMBER_EIGHT_RH`)
- **`100%` Full Closed (Fist):** Flexed to calibrated `closedAngles[ch]` (`30°–70°`)

### Camera Hand Tracking (`CameraSignTracker.tsx`)
- Uses MediaPipe **`GestureRecognizer`** (`gesture_recognizer.task`) with **3D `worldLandmarks`** (invariant to palm rotation) plus neural gesture reinforcement (`Thumb_Up`, `Open_Palm`, `Closed_Fist`, `Pointing_Up`, `Victory`, `ILoveYou`) so **thumb open/half/closed states** track reliably.
- **Steady-Hold Capture (`1.0s / 1.5s / 2.0s`):** Tracks landmark stability until the hand stays steady for the hold duration, then captures & dispatches the sign once to the 3D hand and ESP32 without flooding or jitter.

### Open Portable Wi-Fi Portal (`esp32/` & `arduino/`)
- Ships with **no hardcoded default Wi-Fi** and an **open no-password hotspot (`BionicHand-Setup`)** at `http://192.168.4.1/wifi`.
- Join `BionicHand-Setup` from any phone, pick a Wi-Fi network, enter its password, and tap **Save & Connect**. Once connected to Wi-Fi, the ESP32 closes `BionicHand-Setup`, syncs with Supabase/Vercel, and redirects your browser to the live console.
- Includes `5 × 120ms` PCA9685 I2C retry at boot plus automatic I2C re-probing on `Reset`.

> **Sign-Language Validation Notice:** All `18` handshapes and `23` intents in [`gesture_library/gestures.json`](gesture_library/gestures.json) remain candidate mappings (`linguistic_validation: "unverified"`) until reviewed by a qualified Egyptian Sign Language (ESL) signer.

---

## 4. Quick Start & Local Development

### Run Locally (`http://localhost:3000`) Connected to Live ESP32
```powershell
cd web
npm install
Copy-Item .env.example .env.local   # fill DEVICE_TOKEN + SUPABASE_KV_URL/SECRET to share live ESP32 sync
npm test
npm run dev
```

### Firmware Flashing (`esp32/` PlatformIO or `arduino/` Arduino IDE)
- **PlatformIO (default `esp32dev`, SCL 18 / SDA 19):**
  ```powershell
  cd esp32
  pio run -t upload
  ```
- **Arduino IDE:** Open [`arduino/AI_Bionic_Hand/AI_Bionic_Hand.ino`](arduino/AI_Bionic_Hand/AI_Bionic_Hand.ino), create `secrets.h` from `secrets.example.h`, select **ESP32 Dev Module**, and upload.

### Python Backend & Evaluation Tests
```powershell
.\.venv\Scripts\pytest.exe backend/tests -q
```

---

## 5. Team Members

| No. | Name | No. | Name |
|---:|---|---:|---|
| 01 | **Shadw Farid Mohamed** | 06 | **Ahmed Amin Hassan** |
| 02 | **Zainab Emad Ali** | 07 | **Adham Elsayed Mohamed** |
| 03 | **Mohamed Sabri Mohamed** | 08 | **Islam Elsayed Abuarab** |
| 04 | **Ali Ebrahim Monir** | 09 | **Yousef Mohammed Sorour** |
| 05 | **Ahmed Mohamed Ahmed Ali** | 10 | **Omar Ahmed Elsherbiny** |

---

## 6. Repository Layout & Safety
- `web/` — Next.js 15 console, Three.js 3D hand, Voice-to-Sign, Sequence Builder, MediaPipe 3D Camera Tracker, `/api/v1/*`
- `esp32/` — PlatformIO firmware (100 Hz control loop, PCA9685 `0x40`, Open `BionicHand-Setup` portal)
- `arduino/AI_Bionic_Hand/` — Arduino IDE firmware mirror
- `gesture_library/` — Single source of truth [`gestures.json`](gesture_library/gestures.json)
- `backend/`, `telegram_bot/`, `ai_eval/`, `docs/` — FastAPI AI service, Telegram bot, safety eval suite, engineering guides

Never commit `.env`, `.env.local`, `secrets.h`, API keys, or `DEVICE_TOKEN`. Always keep hands clear of moving servos and keep `GPIO 0` E-Stop accessible.
