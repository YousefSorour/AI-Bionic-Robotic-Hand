# Progress Log

Newest first. Record what was done, what was verified **and how** (simulation vs. real hardware), and open issues.

## 2026-12-16: Website uses the FastAPI backend's AI (one AI, not two)
- The website's text box now sends messages to FastAPI `POST /api/v1/interpret` (`web/src/lib/backend-client.ts`)
  instead of its own TypeScript copy of the AI. `web/src/lib/ai-agent.ts` was removed, and the LLM settings
  moved out of `web/.env.example` (they live only in the backend's `.env`).
- The website still queues commands for the ESP32 itself (cloud sync), so remote control is unchanged.
- Fails closed: if the backend is unset, unreachable, rejects the key or sends a malformed answer, the website
  returns an error and nothing moves. `BACKEND_URL` must be `https://` except for localhost.

**Verified:** 7 web tests (`npm test`), type-check and production build pass. End-to-end with the real backend
(simulated mode) + production website + curl standing in for the ESP32: Arabic greeting → `OPEN_HAND` queued and
delivered; a two-sign sentence → `OPEN_HAND` then `ILY_SHAPE` on successive check-ins; "مش كويس" → refused
(negation); wrong API key → 502 `backend_rejected`; backend off → 502 `backend_unreachable`.
**Not verified:** a hosted (internet) deployment; a real ESP32.

## 2026-12-16: Security fixes to the Wi-Fi setup hotspot, web app and cloud sync
Review of commit `5c72a9e` (Wi-Fi setup hotspot, cloud sync, Next.js web app) found three issues; all fixed:
1. **Setup hotspot was open** and its page could change Wi-Fi, cloud URL and device token with no
   authentication. Now: WPA2 with `WIFI_AP_PASSWORD` from `secrets.h` (build fails without it; hotspot
   refuses the placeholder); pages answer only clients on the hotspot itself; saving requires the current
   device token; cloud URL must be `https://`.
2. **Web app was open by default.** Now every control/status endpoint returns 503 in production until
   `CONTROL_PASSCODE` (≥ 8 chars) is set; only `npm run dev` runs without one.
3. **TLS certificates were not checked** (`setInsecure()`). Now the ESP32 verifies the server against pinned
   roots in `esp32/include/cloud_ca.h` (GTS Root R1/R4 for `*.vercel.app`, ISRG Root X1/X2 for Let's Encrypt
   custom domains); plain `http://` is refused unless `CLOUD_ALLOW_PLAIN_HTTP` is set to 1 for LAN testing.

**Verified:** web type-check + production build pass; production server tested with no / too-short / valid
passcode (503 / 503 / 401 without header, 200 with it); pinned bundle verified against live `*.vercel.app`
and Let's Encrypt chains with OpenSSL; firmware builds for `esp32c3_supermini` and `esp32dev`.
**Not verified on hardware:** hotspot, setup page and HTTPS sync have never run on a real board.

**Open:** ~~two copies of the AI~~ (resolved the same day: the website now uses the backend) —
ESP32-C3 flash is ~97 % full.

## 2026-12-15: Hardware change to 5 × MG995R; AI sentence support; setup guide
**Hardware change (from the team):** 5 × TowerPro MG995R (one per finger), ESP32, servo driver board, regulator.

**Done**
- Gesture library rewritten for 5 actuators (thumb, index, middle, ring, little): 10 handshapes, 11 meanings.
  New: `TWO_FINGERS`, `THREE_FINGERS`, `ILY_SHAPE` (LOVE), `Y_SHAPE`. Number 2 and 3 are now performable.
  **All still linguistically unverified.**
- Firmware 0.2.0: `ACTUATOR_COUNT 5`, PCA9685 channels 0–4, `REST_POSE` 5 zeros; minimum full sweep
  300 → 500 ms and return-to-rest 600 → 800 ms (MG995R is slower and far stronger). `/health` `calibrated`
  now also requires valid pulses. **Compiles (PlatformIO, 86 s); not flashed.**
- AI: a message becomes an **ordered sequence of signs** (rules and LLM); unperformable meanings are reported
  as skipped; max 4 signs per message. The backend runs signs one by one and stops at the first failure.
- **Bug found and fixed:** the rules tier signed "مش كويس" / "not good" / "انت كويس؟" as a thumbs-up.
  Negators and question marks now cap rule confidence (defer to the LLM, or refuse with a reason).
- `ai_eval/` dataset (46 labelled messages) + scorer; rules only: 42/46 correct, **0 dangerous**,
  enforced by a test. `tools/try_ai.py` console.
- Docs: new `SETUP_GUIDE.md` (clone → BotFather → flash → calibrate) and `AI_PIPELINE.md`; hardware
  guide rewritten for an ~12 A worst-case servo load.
- Tests: backend 107 passed, bot 7 passed. Real-process smoke test: backend ↔ mock ESP32 over HTTP,
  3-sign sentence completed in order; device reports 5 actuators.

**Verified only in simulation.** The LLM tier has never been called against the real API.

**Open / waiting on the team**
- **Regulator model** (must supply ≥ 10 A at 5–6 V), battery details, servo driver photo.
- Mechanism photos; calibration of all 5 fingers.
- ESL signer to validate every mapping.

## 2026-12-08: Independent review of the existing software
**Done**
- Re-read the architecture, protocol, gesture library, backend pipeline, and firmware safety path.
- Re-ran tests: `80 passed` (backend), `5 passed` (Telegram bot). Simulation only.
- Corrected the SG90 section in `HARDWARE_GUIDE.md`. The Tower Pro analog page lists 4.8 V and 0.12 s/60° (the table on that page says 0.1 s). It does not list a 6 V rating or a current. Distributor sheets disagree with each other. Servo rail stays at a measured 5.0 V until the real part is identified.
- Firmware: network commands and the serial `pose` command are refused while `open_us == closed_us`, so the placeholder 1500/1500 calibration cannot be treated as a real movement. `cal` (raw pulse) still works for bring-up. Return-to-rest speed is a compile-time check.

**Verified only in simulation / by reading source and published specs. Nothing has run on physical hardware.** Firmware with the calibration guard compiles for `esp32dev` (PlatformIO, this session) and has **not been flashed**.

## 2026-12-08: Phase 1 discovery + software foundation
**Done**
- Repo was empty; created the project structure, backend, Telegram bot, firmware, gesture library, and docs.
- Backend: 74 automated tests pass (simulation). Telegram bot: 5 unit tests pass.
- Real-process smoke test: backend (`DEVICE_MODE=http`) ↔ mock ESP32 on localhost. A message
  produced a completed gesture; the repeat request did not re-execute; e-stop latched; a bad API key got 401.
- Firmware compiles for `esp32dev` with PlatformIO (see build note below).

**Verified only in simulation. Nothing has run on physical hardware.**

**Open issues / waiting on the team**
- Identify the exact ESP32 board, servos, driver board, and battery (photos).
- Describe the mechanical hand (tendon routing) to confirm the actuator mapping.
- All gesture meanings are linguistically unverified (ESL signer needed).
- Servo current figures are estimates; measure them during bring-up.

## Measurements (fill in during bring-up)
| Date | Item | Value | How measured | By |
|---|---|---|---|---|
| | Servo 0 open_us / closed_us | | serial `cal` | |
| | Servo 1 open_us / closed_us | | | |
| | Servo 2 open_us / closed_us | | | |
| | Current, one servo moving / stalled | | multimeter in series | |
| | Buck output voltage under load | | multimeter | |
