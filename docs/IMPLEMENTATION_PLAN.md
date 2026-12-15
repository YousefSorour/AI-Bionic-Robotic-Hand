# Implementation Plan

Status legend: ✅ done (software, tested in simulation) · 🟡 in progress / blocked on info · ⬜ not started

## Phase 1: Discovery & feasibility
| Item | Status |
|---|---|
| Repository inspected (empty except `.gitignore`); dev environment set up (Python 3.13 venv, PlatformIO) | ✅ |
| Architecture proposed (`SYSTEM_ARCHITECTURE.md`) | ✅ |
| Hardware research, power budget, wiring plan (`HARDWARE_GUIDE.md`) | ✅ draft |
| Feasibility & mapping (`GESTURE_MAPPING.md`) | ✅ updated 2026-12-15 for **5 × MG995R, one per finger** |
| **Exact part identification** (ESP32, servos, driver, battery, mechanism) | 🟡 **blocked: needs photos from team** |

## Phase 2: Backend & Telegram
| Item | Status |
|---|---|
| FastAPI app, settings, API-key auth, request validation | ✅ |
| Telegram bot (allowlist, progress message, Arabic replies, /stop /reset /do /status /gestures) | ✅ unit-tested; **not yet run against real Telegram** |
| AI pipeline: normaliser → rules → optional LLM → translator | ✅ LLM path tested with a fake client only |
| Sentence → ordered sign sequence (max 4), negation/question guard | ✅ 2026-12-15 |
| AI evaluation set + scorer (`ai_eval/`), try-it console (`tools/try_ai.py`) | ✅ rules-only 42/46, 0 dangerous |
| Simulated ESP32 + mock ESP32 HTTP server | ✅ |

## Phase 3: Gesture engine
| Item | Status |
|---|---|
| Library schema, loader, cross-checks, command builder, motion-limit validation | ✅ |
| Initial vocabulary (6 handshapes, 9 intents) | ✅ all **linguistically unverified** |
| ESL validation of each mapping by a qualified signer | ⬜ **team action** |

## Phase 4: ESP32 firmware
| Item | Status |
|---|---|
| Modular firmware: Wi-Fi/mDNS, HTTP API, validation, dedup, motion easing, e-stop button, watchdog, idle relax, calibration console | ✅ compiles; **never run on hardware** |
| Confirm board, driver and pins; first power-up | ⬜ after Phase 1 photos |
| Per-servo calibration → `HAND_CALIBRATED 1` | ⬜ |

## Phase 5: Integration
Telegram → backend → ESP32 → servos, with the acceptance checklist in `TESTING.md` §8. ⬜

## Phase 6: Optimisation & demo
- Labelled test set of ~100 real team messages; measure rules-only vs LLM accuracy; tune the threshold and choose the model.
- Tune keyframe timing for smoothness; measure end-to-end latency (target < 2 s to start of motion).
- Optional: hardware output-disable (PCA9685 OE pin → ESP32 GPIO) for an e-stop that does not depend on I2C.
- Optional: multi-sign sequences, more servos, a wrist.
- Demo script, video, and a limitations slide. ⬜

## Immediate next steps (priority order)
1. **Team:** send the photos and answers listed at the end of `HARDWARE_GUIDE.md`.
2. **Team:** follow `SETUP_GUIDE.md` steps 1–6 on your laptops (bot token, `.env`, simulated run).
3. **AI owner:** run `ai_eval/evaluate.py --llm` once with a real API key (the LLM tier has only been tested with a fake client), grow `ai_eval/dataset.jsonl` with real team messages, and pick the model.
4. Then: identify the regulator (≥10 A needed), wire per the Hardware Guide, and calibrate all five fingers.
5. In parallel: find an ESL signer or reference to validate the vocabulary.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Parts differ from assumptions | Firmware/wiring changes | Driver abstraction, config-only pin changes, verification before wiring |
| Regulator too weak for 5 × MG995R (~12 A worst case) | Jitter, ESP32 resets, overheated wires | ≥10 A regulator, separate power bus, ≥18 AWG wire, fuse (HARDWARE_GUIDE §2–4) |
| MG995R strong enough to break printed fingers/tendons | Mechanical damage during calibration | Small calibration steps, hard pulse limits, 500 ms minimum full sweep |
| Gesture meanings wrong in ESL | Miscommunication, credibility | Unverified flags, explanations in replies, signer validation, strict mode |
| Expectation mismatch ("full sign language") | Disappointed reviewers | Clear documented scope: static handshapes, limited vocabulary |
| LLM cost, latency, or outage | Slow or failed replies | Rules-first; LLM optional; every failure results in no movement |
| Wi-Fi/mDNS issues at the venue | Demo fails | Fixed IP fallback; phone hotspot; simulation mode as backup |
| Telegram bot token leak | Strangers control the hand | `.env` git-ignored; user allowlist; rotate via BotFather |
