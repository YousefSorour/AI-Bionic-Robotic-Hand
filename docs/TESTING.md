# Testing Guide

Commands are for Windows PowerShell, run from the repo root unless noted.
On macOS/Linux, replace `.venv\Scripts\python.exe` with `.venv/bin/python`.

## 0. One-time setup

```powershell
python -m venv .venv            # if `python` fails, use your Miniconda python.exe path
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r telegram_bot\requirements.txt
Copy-Item .env.example .env     # then edit .env
```

## 1. Automated tests (no hardware, no internet, no API key)

```powershell
cd backend;  ..\.venv\Scripts\python.exe -m pytest -q;  cd ..
.\.venv\Scripts\python.exe -m pytest -q telegram_bot\tests
```
Expected: all tests pass (`107 passed` in `backend`, `7 passed` in `telegram_bot`, re-run 2026-12-15).

AI quality: `.\.venv\Scripts\python.exe ai_eval\evaluate.py` (rules only: 42/46 correct, 0 dangerous).
These cover normalisation, phrase matching (including the "لا inside السلام" trap), LLM
failure modes with a fake client, motion-limit validation, idempotency, busy/e-stop/
offline/timeout handling, the HTTP client against the mock ESP32, and the API auth.

**What they do NOT prove:** anything about real servos, power, Wi-Fi, or the mechanism.

## 2. Run the backend in simulation

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
http://127.0.0.1:8000/docs lists every endpoint. Protected endpoints need the
`X-API-Key` header, which is easiest to send from PowerShell:

```powershell
$h = @{ 'X-API-Key' = '<BACKEND_API_KEY from .env>' }
$body = [Text.Encoding]::UTF8.GetBytes('{"text":"السلام عليكم","request_id":"manual-1"}')
Invoke-RestMethod http://127.0.0.1:8000/api/v1/messages -Method Post -Headers $h -Body $body -ContentType 'application/json; charset=utf-8'
```
Expected: `interpretation.intent_id = GREETING`, `execution.status = completed`, `simulated = True`.

Dry run (AI only, never moves anything): `POST /api/v1/interpret` with `{"text": "..."}`.

## 3. Exercise the real HTTP path with the mock ESP32

```powershell
# terminal 1
.\.venv\Scripts\python.exe tools\mock_esp32.py --time-scale 0.2
# .env: DEVICE_MODE=http  DEVICE_BASE_URL=http://127.0.0.1:8081   (DEVICE_TOKEN shared)
# terminal 2: start the backend as in step 2 and send a message
```

## 4. Telegram bot

1. Create a bot with **@BotFather**, then put the token in `.env` as `TELEGRAM_BOT_TOKEN`.
2. Start the backend (step 2), then: `.\.venv\Scripts\python.exe -m telegram_bot.bot`
3. Message your bot. It replies with your numeric user ID and refuses you. Put that ID in
   `ALLOWED_TELEGRAM_USER_IDS` and restart the bot.
4. Try: `السلام عليكم` (✅ executed), `شكراً` (❌ explained), `السلام عليكم شكرا` (asks for
   both: greeting signed, thanks skipped with a reason), `/gestures`, `/status`, `/do FIST`, `/stop`, `/reset`.

## 5. Optional: LLM tier

1. `ant auth login` (or set `ANTHROPIC_API_KEY` in `.env`).
2. `.env`: `LLM_ENABLED=true`. Restart the backend.
3. `POST /api/v1/interpret` with `ازيك يا صاحبي عامل ايه` should give `method = llm`, `GREETING`.
Each LLM call costs money; rule-matched phrases never call the API.

## 6. Firmware build & flash

```powershell
Copy-Item esp32\include\secrets.example.h esp32\include\secrets.h   # then edit Wi-Fi + token
cd esp32
..\.venv\Scripts\pio.exe run                 # compile
..\.venv\Scripts\pio.exe run -t upload       # flash (USB cable connected)
..\.venv\Scripts\pio.exe device monitor      # serial console, 115200 baud
```
Expected boot output includes the firmware banner, `HAND_CALIBRATED=0` warning, the
Wi-Fi IP, and `mDNS: http://bionic-hand.local`. If upload fails, hold **BOOT** while it
says "Connecting...". Install the CP210x or CH340 USB driver if no COM port appears.

## 7. Calibration (serial console): do this before any network gesture

> The full, current procedure for five fingers is in [SETUP_GUIDE.md](SETUP_GUIDE.md) step 9. Summary:

Precondition: Hardware Guide steps 1–5 done. **Start with the servo horn detached**,
then repeat with the mechanism attached.

```
status                 → driver_ok=1 expected
cal 0 1500             → thumb servo to centre
cal 0 1400 / 1300 ...  → step toward "finger open"; stop before binding/buzzing
                         note the value → open_us for actuator 0
cal 0 1600 / 1700 ...  → step toward "finger closed"; note → closed_us
relax
(repeat for actuators 1–4: index, middle, ring, little)
```
`pose` is refused while `open_us == closed_us` (the shipped placeholder is 1500/1500).
`cal` is the only motion command that works before those two numbers differ.
1. Write the values into `ACTUATORS[]` in `esp32/include/config.h`. `open_us` and
   `closed_us` must be different and both inside `min_us`..`max_us`. Keep `min_us`/`max_us`
   a little outside open/closed, but still inside the safe mechanical range.
2. Set `HAND_CALIBRATED 1`, rebuild, and flash.
3. Test slowly: `pose 0 0 100 100 100`, `pose 100 0 100 100 100`, `pose 100 100 100 100 100`. Then from Telegram: `/do FIST`.
4. Record the values and observations in `docs/PROGRESS_LOG.md`.

Press the **BOOT button** at any time for an emergency stop (servos go limp). Clear it with `reset`.

## 8. Integration acceptance checklist (Phase 5)

| Test | Expected |
|---|---|
| Message "السلام عليكم" | hand opens, holds, returns to rest; Telegram shows ✅ |
| Same message delivered twice (restart the bot while processing) | hand moves once |
| Second message while moving | "busy" reply, no queued move |
| BOOT button during a gesture | servos go limp; next message gets the e-stop reply |
| Sentence `السلام عليكم، بحبك، تمام` | three signs in order; one ✅ line per sign |
| BOOT button between two signs of a sentence | remaining signs not executed; reply marks them |
| ESP32 unplugged | "hand not connected" reply within ~3 s |
| Wi-Fi router off mid-gesture | gesture finishes and returns to rest |
| Unsupported phrase | explanation; no movement |
| Gesture duration | measure with a phone video against `duration_ms` |
