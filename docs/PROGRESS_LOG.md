# Progress Log

Newest first. Record what was done, what was verified **and how** (simulation vs. real hardware), and open issues.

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
