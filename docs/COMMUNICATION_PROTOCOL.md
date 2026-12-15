# Backend ↔ ESP32 Communication Protocol (v1)

## 1. Decision: HTTP REST, with the ESP32 as the server

| Option | Pros | Cons for this prototype |
|---|---|---|
| **HTTP REST (chosen)** | Built into Arduino-ESP32 (`WebServer`), no extra infrastructure, testable with `curl` and a browser, simple request/response matches "run gesture → status" | Backend must reach the ESP32's IP (same LAN); status needs polling |
| MQTT | Decoupled, works across networks, natural pub/sub status | Requires running and securing a broker (Mosquitto), plus QoS and retained-message subtleties: more moving parts for beginners |
| WebSocket | Push status, bidirectional, low latency | Connection lifecycle and reconnect logic on both sides; harder to debug |

The backend and ESP32 sit on the same Wi-Fi network, gestures last a few seconds,
and polling every 200 ms is cheap. HTTP is the simplest reliable choice.
**Limitation:** it does not work across NAT/the internet. If the hand must be
controlled remotely later, switch to MQTT, or to an ESP32-initiated WebSocket. The
backend's `DeviceClient` interface makes this a contained change.

## 2. Addressing & authentication

- Base URL: `http://bionic-hand.local` (mDNS), or the IP printed on the serial monitor at boot.
  If `.local` does not resolve on your PC, use the IP.
- Every endpoint except `/api/v1/health` requires the header `X-Device-Token: <DEVICE_TOKEN>`.
  The token is compared in constant time.
- **Security limitation:** plain HTTP on the LAN, so the token is visible to anyone
  sniffing that Wi-Fi network. Acceptable for a lab prototype on a private network;
  do not use this on public Wi-Fi.

## 3. Endpoints

### `GET /api/v1/health`
```json
{ "device": "bionic-hand", "firmware": "0.1.0", "protocol": 1, "state": "idle",
  "uptime_ms": 123456, "actuators": 3, "current_command_id": null, "wifi_rssi": -58,
  "calibrated": true, "driver_ok": true, "energized": false, "pose": [0,0,0,0,0] }
```
`state` ∈ `idle | executing | estop | error`.

### `POST /api/v1/commands`
```json
{ "command_id": "763493039f49508f91f722385e861e6b",
  "type": "execute_gesture",
  "gesture_id": "POINT_INDEX",
  "frames": [ { "p": [0,   0, 100, 100, 100], "move_ms": 800, "hold_ms": 0 },
              { "p": [100, 0, 100, 100, 100], "move_ms": 600, "hold_ms": 2000 } ],
  "return_to_rest": true }
```
- `p` = flexion percent per actuator in library order `[thumb, index, middle, ring, little]`. **0 = open, 100 = closed.**
  The firmware converts percent to pulse width using its own calibration, so **no
  message can command a pulse outside the calibrated range**.
- Each frame: move to `p` over `move_ms` with smoothstep easing, then hold for `hold_ms`.
- `return_to_rest: true` appends a `RETURN_TO_REST_MS` move to the rest pose.

| Response | Meaning |
|---|---|
| `202` `{"command_id","status":"accepted","error":null,"duplicate":false}` | Started |
| `200` `{..., "duplicate": true}` | **This `command_id` was already received**; reports its status and **does not move again** |
| `400` `{"error": "<code>", "message"?}` | Malformed or unsafe (see validation) |
| `401` `{"error":"unauthorized"}` | Bad or missing token |
| `409` `{"error":"busy"}` | Another command is executing |
| `423` `{"error":"estop_active"}` | E-stop latched; call `/reset` first |
| `503` `{"error":"not_ready","message":"not_calibrated" \| "driver_not_found" \| ...}` | Device up but cannot move |

### `GET /api/v1/command?id=<command_id>`
`{"command_id", "status": "accepted|executing|completed|aborted|failed|unknown", "error"}`.
`unknown` means the device has no record of it (never received, evicted from the
16-entry history, or the device rebooted).

### `POST /api/v1/stop`: emergency stop
Aborts motion, **de-energises all servos** (no pulses, so the fingers go limp), and
latches `state = estop`. All commands get `423` until a reset.

### `POST /api/v1/reset`
Clears `estop`/`error` back to `idle`. Only do this after checking the hand is safe.

## 3b. Sentences (several signs)

A message such as "السلام عليكم، بحبك" becomes several signs. The backend sends **one command per
sign**, waits for `completed`, then sends the next. It holds its device lock for the whole sentence,
so no other message can interleave, and it stops at the first sign that does not complete.
Each sign gets its own `request_id` suffix (`.0`, `.1`, …), so each has its own `command_id`,
and duplicate protection still applies per sign. The wire protocol is unchanged.

## 4. Validation (enforced by BOTH backend and firmware)

| Rule | Limit |
|---|---|
| Frames per command | 1–12 |
| Positions | integers 0–100, exactly 5 (one per finger) |
| `move_ms` | 150–5000 |
| `hold_ms` | 0–5000 |
| Total of all frames | ≤ 20 000 ms |
| Speed | a full 0→100 % travel must take ≥ 500 ms (proportional for smaller moves; protects fingers from the strong MG995R) |

The limits live in `backend/app/config.py` and `esp32/include/config.h`. **Keep them identical.**

## 5. Reliability semantics

```
backend                                   ESP32
  │ GET /health  (online? idle? calibrated?)│
  │────────────────────────────────────────►│
  │ POST /commands {command_id=X}           │
  │────────────────────────────────────────►│ validate → start motion
  │◄──────────────────────── 202 accepted ──│
  │ GET /command?id=X  every 200 ms         │
  │────────────────────────────────────────►│
  │◄────────────────── executing/completed ─│
  │ (if no "completed" by plan + 3 s)       │
  │ POST /stop ────────────────────────────►│ de-energise, latch
```

- **Duplicate protection, two layers:**
  1. The backend caches results per `request_id` (`tg-<chat>-<message>`), so a re-delivered
     Telegram update returns the cached result.
  2. `command_id = uuid5(request_id)` is deterministic, and the ESP32 remembers the last
     16 IDs. A retried POST after a lost response returns `duplicate: true` instead of moving twice.
- **Retries:** the backend retries the POST up to 2 times **only on network errors**.
  This is safe because of layer 2. It never retries on 4xx.
- **Completion is confirmed, never assumed.** If the device does not report `completed`
  within the planned duration + 3 s, the backend sends `/stop` and reports `timeout`.
- **Wi-Fi loss during a gesture:** the gesture is bounded and finishes on its own; the
  firmware's control task does not depend on the network. A firmware watchdog aborts any
  sequence that overruns its plan by 2 s.
- **Known gap:** the duplicate history is in RAM. If the ESP32 reboots between a POST and a
  retry, the retry can execute again. The gesture is still bounded and validated.
