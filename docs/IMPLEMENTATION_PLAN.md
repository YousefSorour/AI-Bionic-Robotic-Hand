# Implementation Plan

Status legend: ✅ done (software, tested in simulation) · 🟡 in progress / blocked on info · ⬜ not started

## Phase 1: Discovery & feasibility
| Item | Status |
|---|---|
| Repository inspected (empty except `.gitignore`); dev environment set up (Python 3.13 venv, PlatformIO) | ✅ |
| Architecture proposed (`SYSTEM_ARCHITECTURE.md`) | ✅ |
| Hardware research, power budget, wiring plan (`HARDWARE_GUIDE.md`) | ✅ draft |
| Three-servo feasibility & mapping (`GESTURE_MAPPING.md`) | ✅ draft; mapping is **provisional** |
| **Exact part identification** (ESP32, servos, driver, battery, mechanism) | 🟡 **blocked: needs photos from team** |

## Phase 2: Backend & Telegram
| Item | Status |
|---|---|
| FastAPI app, settings, API-key auth, request validation | ✅ |
| Telegram bot (allowlist, progress message, Arabic replies, /stop /reset /do /status /gestures) | ✅ unit-tested; **not yet run against real Telegram** |
| AI pipeline: normaliser → rules → optional LLM → translator | ✅ LLM path tested with a fake client only |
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
2. **Team:** create the Telegram bot token and `.env`, and run `TESTING.md` §1–4 on your laptops.
3. Then: confirm the mapping, wire per the Hardware Guide (after review), and calibrate.
4. In parallel: find an ESL signer or reference to validate the vocabulary.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Parts differ from assumptions | Firmware/wiring changes | Driver abstraction, config-only pin changes, verification before wiring |
| SG90 too weak for the 3-finger coupled group | Fingers do not fully close | Short horn radius, low-friction tendons, MG90S upgrade |
| Underpowered servo supply | Jitter, ESP32 resets | ≥3 A 5 V buck, bulk capacitor, separate rails, common ground |
| Gesture meanings wrong in ESL | Miscommunication, credibility | Unverified flags, explanations in replies, signer validation, strict mode |
| Expectation mismatch ("full sign language") | Disappointed reviewers | Clear documented scope: static handshapes, limited vocabulary |
| LLM cost, latency, or outage | Slow or failed replies | Rules-first; LLM optional; every failure results in no movement |
| Wi-Fi/mDNS issues at the venue | Demo fails | Fixed IP fallback; phone hotspot; simulation mode as backup |
| Telegram bot token leak | Strangers control the hand | `.env` git-ignored; user allowlist; rotate via BotFather |
