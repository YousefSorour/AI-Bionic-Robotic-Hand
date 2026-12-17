# Setup Guide: from `git clone` to a signing hand

Follow the steps in order. Steps 1–6 need **no hardware**: you can build and test the
whole AI + Telegram system on a laptop with a simulated hand. Steps 7–10 connect the
real ESP32 and servos.

Commands are for **Windows PowerShell**. On macOS/Linux, use `python3` and replace
`.\.venv\Scripts\python.exe` with `.venv/bin/python` (and `pio.exe` with `pio`).

---

## 0. What you need

| | |
|---|---|
| Software | Git · **Python 3.11+** · (for the firmware) VS Code + PlatformIO extension, or the PlatformIO CLI |
| Accounts | A Telegram account (phone app or desktop) |
| Optional | An Anthropic API key for the LLM tier (the system works without it) |
| Hardware (steps 7+) | ESP32-C3 board · PCA9685 servo driver · 5 × MG995R · LM2596 (logic rail) **plus** a 5–6 V regulator rated ≥ 10 A (servo rail) · 12 V battery · USB **data** cable · multimeter. **Read [HARDWARE_GUIDE.md](HARDWARE_GUIDE.md) before wiring.** |

---

## 1. Get the code and install Python packages

```powershell
git clone <this-repo-url> AI-Bionic-Robotic-Hand
cd AI-Bionic-Robotic-Hand
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r telegram_bot\requirements.txt
```

> If `python` is not found or opens the Microsoft Store, use the Python launcher (`py -3.12 -m venv .venv`)
> or the full path to your `python.exe` (e.g. from Miniconda). After the venv exists, always use
> `.\.venv\Scripts\python.exe` as shown.

## 2. Create your `.env` (secrets live here, never in git)

```powershell
Copy-Item .env.example .env
# generate two random secrets and paste them into .env:
.\.venv\Scripts\python.exe -c "import secrets; print('BACKEND_API_KEY=' + secrets.token_urlsafe(32)); print('DEVICE_TOKEN=' + secrets.token_urlsafe(32))"
```

Open `.env` in an editor and set `BACKEND_API_KEY` and `DEVICE_TOKEN` to those values.
Leave `DEVICE_MODE=simulated` for now. `.env` is in `.gitignore`; **never commit it**.

## 3. Run the automated tests

```powershell
cd backend; ..\.venv\Scripts\python.exe -m pytest -q; cd ..
.\.venv\Scripts\python.exe -m pytest -q telegram_bot\tests
```
Expected: everything passes (`107 passed` and `7 passed` at the time of writing). The
tests use a simulated hand and a fake LLM, so they need no internet, keys, or hardware.

## 4. Talk to the AI directly (no Telegram, nothing moves)

```powershell
.\.venv\Scripts\python.exe tools\try_ai.py
> السلام عليكم، بحبك
  status     : success  (method=rules, confidence=1.00)
  sign 1     : GREETING      -> OPEN_HAND
  sign 2     : LOVE          -> ILY_SHAPE
> مش كويس
  status     : unsupported  ...  reason : negation - ...
```
And measure accuracy on the labelled dataset: `.\.venv\Scripts\python.exe ai_eval\evaluate.py`.
See [AI_PIPELINE.md](AI_PIPELINE.md) for how this works and how to extend it.

## 5. Create your Telegram bot

1. In Telegram, open a chat with **@BotFather** (the official bot with a blue check mark).
2. Send `/newbot`. Give it a display name (e.g. `Bionic Hand`), then a username that **ends in `bot`**
   (e.g. `our_bionic_hand_bot`). It must be unique on Telegram.
3. BotFather replies with a **token** like `1234567890:AAH...`. Put it in `.env`:
   `TELEGRAM_BOT_TOKEN=1234567890:AAH...`.
   **Anyone with this token controls your bot.** If it leaks, send `/revoke` to BotFather.
4. Optional, to get a command menu in the chat: send BotFather `/setcommands`, choose your bot, and paste:
   ```
   start - Help
   gestures - List available signs
   status - Hand status
   do - Run a gesture by ID (testing)
   stop - Emergency stop
   reset - Clear the emergency stop
   ```

## 6. Run the system with a simulated hand

Use **two terminals**, both in the repo root.

```powershell
# Terminal 1: backend (AI + gesture engine + simulated hand)
cd backend; ..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
```powershell
# Terminal 2: Telegram bot
.\.venv\Scripts\python.exe -m telegram_bot.bot
```

1. Message your bot `/start`. It **refuses you and shows your numeric user ID**. Only users in
   the allowlist may move the hand.
2. Put the ID in `.env`: `ALLOWED_TELEGRAM_USER_IDS=123456789` (comma-separate several people).
   Restart the bot (Ctrl+C in terminal 2, run it again).
3. Send `السلام عليكم، بحبك`. The bot replies ✅ with each sign and a **🧪 simulation** note.

The laptop must stay on and connected to the internet while the bot runs. It uses
long polling, so no public IP or port forwarding is needed.

---

## 7. Flash the ESP32 firmware

1. **Install PlatformIO.** Either:
   - VS Code → Extensions → install **PlatformIO IDE**, then *File → Open Folder* → `esp32/`; or
   - the CLI: `.\.venv\Scripts\python.exe -m pip install platformio` (then use `.\.venv\Scripts\pio.exe`).
2. **USB driver:** plug in the ESP32 with a **data** USB cable (some cables carry power only). If no
   new COM port appears in Device Manager, install the **CP210x** or **CH340** driver (check the chip
   next to the USB connector).
3. **Wi-Fi and token:**
   ```powershell
   Copy-Item esp32\include\secrets.example.h esp32\include\secrets.h
   ```
   Edit `esp32/include/secrets.h`: set `WIFI_SSID` and `WIFI_PASSWORD` of a **2.4 GHz** network (the
   ESP32 cannot join 5 GHz-only Wi-Fi). Set `DEVICE_TOKEN` to **exactly** the same value as
   `DEVICE_TOKEN` in `.env`. Set `WIFI_AP_PASSWORD` (8–63 characters) — the password of the
   `BionicHand-Setup` hotspot the board opens when it cannot join Wi-Fi; the firmware will not compile
   without it and will not open the hotspot with the placeholder value. On that hotspot's setup page,
   saving needs the current `DEVICE_TOKEN`, and the cloud URL must be `https://`. `secrets.h` is git-ignored.
4. **Choose your board's environment** in `esp32/platformio.ini`:

   | Your board | Environment |
   |---|---|
   | ESP32-C3 **SuperMini** (tiny board, USB-C wired straight to the chip) | `esp32c3_supermini` (default) |
   | ESP32-C3-DevKitM-1, or a C3 board with a CP2102/CH340 chip near the USB port | `esp32c3_devkitm` |
   | Classic ESP32-WROOM-32 DevKit | `esp32dev` |

   Then set **your** SDA/SCL pins in the *BOARD PINS* block at the top of `esp32/include/config.h`
   (ESP32-C3 default: SDA = GPIO 6, SCL = GPIO 7).
5. **Build, upload, and open the serial monitor** (replace the environment name if needed):
   ```powershell
   cd esp32
   ..\.venv\Scripts\pio.exe run -e esp32c3_supermini              # first build downloads the toolchain (10–30 min)
   ..\.venv\Scripts\pio.exe run -e esp32c3_supermini -t upload    # if it fails: hold BOOT, tap RESET, release BOOT, retry
   ..\.venv\Scripts\pio.exe device monitor                        # 115200 baud; Ctrl+C to exit
   ```
   On a SuperMini, the COM port can change after uploading (native USB re-enumerates). If the monitor
   shows nothing, press **RESET** once, or re-run `device monitor`.
   Expected output:
   ```
   === bionic-hand firmware 0.2.0 (protocol v1) ===
   [boot] HAND_CALIBRATED=0: network gestures are refused. Calibrate via serial (`help`).
   [wifi] connected, IP 192.168.1.57, RSSI -55 dBm
   [wifi] mDNS: http://bionic-hand.local
   ```
   **Write down the IP address.**

## 8. Connect the backend to the ESP32

The laptop running the backend and the ESP32 must be on the **same Wi-Fi network**.

1. In `.env`:
   ```
   DEVICE_MODE=http
   DEVICE_BASE_URL=http://192.168.1.57      # the IP from step 7 (or http://bionic-hand.local)
   ```
2. Restart the backend (terminal 1).
3. Check the link: in Telegram send `/status`. It should show `bionic-hand`, firmware `0.2.0`,
   and the Wi-Fi signal. Or open `http://192.168.1.57/api/v1/health` in a browser.
4. Sending a phrase now replies **🔧 not calibrated**. That is correct and expected: the firmware
   refuses to move uncalibrated servos.

> Tip: give the ESP32 a fixed IP in your router (DHCP reservation) so the address never changes.
> On a phone hotspot, use the IP printed on the serial monitor each time.

## 9. Wire the servos and calibrate each finger

**Read [HARDWARE_GUIDE.md](HARDWARE_GUIDE.md) Sections 2–5 first**, and wire as shown there.
Calibration finds, for every finger, the pulse width where it is fully **open** and fully **closed**.

In the serial monitor (`pio device monitor`):
```
status                    → expect driver_ok=1
cal 0 1500                → thumb servo (0) to its centre
cal 0 1400 ... 1300 ...   → step toward "finger open" in steps of 50, then 10.
                            STOP before the tendon is slack/the finger hits its stop or the servo buzzes.
                            Note the value → open_us for actuator 0
cal 0 1600 ... 1700 ...   → step toward "finger closed"; stop before it strains → closed_us
relax
(repeat for 1 = index, 2 = middle, 3 = ring, 4 = little)
```
1. Write the ten values into `ACTUATORS[]` in `esp32/include/config.h`. Set `min_us`/`max_us` a little
   outside open/closed, but still inside the safe mechanical range.
2. Set `#define HAND_CALIBRATED 1`, then rebuild and upload (step 7.5).
3. Test slowly from the serial console: `pose 0 0 100 100 100`, then `pose 100 100 100 100 100`.
   The hand moves, holds, and returns to open.
4. Record the values in `docs/PROGRESS_LOG.md`.

**Emergency stop at any time:** press the ESP32's **BOOT** button (servos go limp), send `/stop` in
Telegram, or switch off the servo power. Clear the software stop with `reset` (serial) or `/reset` (Telegram).

## 10. The full demo

Backend (terminal 1) and bot (terminal 2) running, ESP32 powered and calibrated:

| Send in Telegram | Expected |
|---|---|
| `السلام عليكم` | hand opens, holds ~2 s, returns to rest; ✅ reply |
| `السلام عليكم، بحبك، تمام` | three signs one after another; ✅ reply listing each |
| `واحد اتنين تلاته` | counts 1, 2, 3 |
| `شكراً` | ❌ explanation (needs arm motion); no movement |
| `مش كويس` | ❌ explanation (negation); no movement |
| `/do FIST` | runs one gesture directly (mechanical testing) |
| `/stop` | servos go limp immediately |

### Optional: enable the LLM tier (understands free-form dialect)

1. Get an API key from the Anthropic Console and add `ANTHROPIC_API_KEY=...` to `.env`
   (or run `ant auth login` if you use the Anthropic CLI).
2. Set `LLM_ENABLED=true` in `.env` and restart the backend.
3. Try `ازيك يا صاحبي عامل ايه` in `tools\try_ai.py --llm`: `method=llm`, `GREETING`.
Each LLM call costs a small amount of money. Exact phrases are answered by the free rules tier and never reach the API.

## 11. Optional: the website (`web/`)

The website is a second way to control the hand (3D hand, text box, gesture buttons, finger sliders,
stop/reset). It has **no AI of its own**: the text box sends the message to the FastAPI backend
(`POST /api/v1/interpret`, the same AI the Telegram bot uses), then queues the chosen gestures. The ESP32
fetches them by checking in with the website over the internet (`/api/v1/device/sync`), so the
hand does not need to be on the same Wi-Fi as the website.

```
Website text box → Next.js server → FastAPI /api/v1/interpret (the AI) → gesture IDs
                         ↓ queue
ESP32 checks in every 0.2–0.5 s ← picks up the command → servos
```

Run it locally (needs [Node.js](https://nodejs.org) 22+):

1. Start the backend (step 6, terminal 1).
2. Create `web/.env.local` from `web/.env.example`. Set `BACKEND_API_KEY` to the same value as in the
   root `.env`, and set `BACKEND_URL=http://127.0.0.1:8000`.
3. Run:
   ```powershell
   cd web
   npm ci
   npm test
   npm run dev
   ```
4. Open http://localhost:3000. Without an ESP32 checking in, typing a message shows the AI's
   decision, but the hand status says **device offline**.

To use it from anywhere, deploy `web/` to Vercel and the backend to an `https://` host. Set
`BACKEND_URL`, `BACKEND_API_KEY`, `CONTROL_PASSCODE` (8+ characters; the deployed site refuses control
without it), `DEVICE_TOKEN`, and the Upstash Redis variables. On the ESP32, enter the site's
`https://` address on the `BionicHand-Setup` hotspot page or in `CLOUD_BASE_URL` in `secrets.h`.

---

## Troubleshooting

| Symptom | Likely cause → fix |
|---|---|
| Bot says "🔒 غير مسموح" | Your user ID is not in `ALLOWED_TELEGRAM_USER_IDS` → add it, restart the bot |
| Bot says "الخادم غير متاح" | Backend not running, or `BACKEND_API_KEY` differs between bot and backend (same `.env`) |
| Bot never answers | Wrong `TELEGRAM_BOT_TOKEN`, no internet, or two copies of the bot running with the same token |
| `/status` → "📡 تعذر الوصول" | ESP32 off, on another network, wrong `DEVICE_BASE_URL`, or `.local` names don't resolve on your PC → use the IP |
| Every move → "rejected … unauthorized" | `DEVICE_TOKEN` in `.env` ≠ `DEVICE_TOKEN` in `secrets.h` → fix, re-upload |
| "🔧 not calibrated" | Expected until step 9 is done and `HAND_CALIBRATED 1` is flashed |
| `driver_ok=0` | PCA9685 SDA/SCL swapped, VCC not on 3V3, missing GND, or a different I2C address |
| Servos twitch / ESP32 reboots when moving | Regulator too weak or thin wires → [HARDWARE_GUIDE.md](HARDWARE_GUIDE.md) Section 2 |
| Upload stuck on "Connecting…" | Hold **BOOT** while it connects; try another USB cable/port; close the serial monitor |
| ESP32 never connects to Wi-Fi | 5 GHz network, wrong password, or captive-portal (university) Wi-Fi → use a phone hotspot. ESP32-C3 SuperMini: set `WIFI_REDUCED_TX_POWER 1` in `config.h` (known antenna issue on some boards) |
| Build error "an I2C pin is also the e-stop (BOOT) button" | Your SDA/SCL is on GPIO 9 → move that wire to GPIO 6/7 and update `config.h` |
| Arabic shows as `???` in PowerShell | Run `chcp 65001` first; the bot and Telegram itself are unaffected |
