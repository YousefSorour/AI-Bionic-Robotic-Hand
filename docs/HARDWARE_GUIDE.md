# Hardware Guide

> **Status: nothing here has been verified on the physical parts yet.**
> Values marked **VERIFY** are assumptions until we have the exact part numbers
> or photos (checklist at the end). **Do not connect the servo power rail until
> you have read Sections 2–4.** Five MG995R servos can draw more than 10 A;
> wiring that is fine for small servos can overheat at that current.

## 1. Components

| Component | What we have / assume | Confidence | Why it matters |
|---|---|---|---|
| ESP32 board | **ESP32-C3** (team, 2026-12-15). Exact board (SuperMini / DevKitM-1 / XIAO) **VERIFY** | Chip confirmed | Single-core RISC-V, GPIO 0–21. Firmware environment and pins: `esp32/platformio.ini`, `esp32/include/config.h` (BOARD PINS block) |
| 5 × servos | **TowerPro MG995R** (metal gear), one per finger | Model confirmed by the team; genuine vs clone **VERIFY** | Clones vary in pulse range, torque, current, and jitter |
| Servo driver board | PCA9685 16-channel I2C board (the usual "servo driver board") | **VERIFY** | If it is something else, change `SERVO_DRIVER` in `esp32/include/config.h` |
| Regulator | **LM2596 buck module** (team, 2026-12-15) | Confirmed | ❌ **Too small for the servos** (~2–3 A real vs ~12 A worst case). Keep it for the ESP32 + PCA9685 logic only; the servos need a separate ≥ 10 A regulator (Section 2) |
| Battery / supply | 12 V battery (chemistry unknown) | **VERIFY** | Input to the regulator; sets runtime, charging, and protection needs |

### MG995R: what published sources say (they disagree)

No official TowerPro MG995R datasheet was found (searched 2026-12-15). Reseller and
database listings often mix it up with its sibling, the MG996R:

| Spec | Published values | Notes |
|---|---|---|
| Operating voltage | **4.8–7.2 V** (servo database); 4.8–6.6 V on some MG995 listings | We will **never exceed 6.0 V** |
| Stall torque | 8.5 kg·cm @ 4.8 V / 10 kg·cm @ 6 V (one sheet); 13–15 kg·cm on others | Strong enough to snap a printed finger or tendon |
| Speed | about 0.2 s/60° (no load) | Hence the 500 ms minimum for a full sweep in the firmware |
| Running current | 0.5–0.9 A @ 6 V (MG996R listing) | **Estimate**: measure yours |
| **Stall current** | **about 2.5 A @ 6 V** (MG996R listing; no MG995R figure found) | **Estimate**: design for it, then measure |
| Control | 50 Hz, about 1000–2000 µs (many units accept 500–2500 µs) | Endpoints vary per unit, so each servo is calibrated |

## 2. Power budget: the most important section

| Load | Typical (moving) | Worst case (design for this) |
|---|---|---|
| 5 × MG995R | 2.5–4.5 A (5 × 0.5–0.9 A) | **~12.5 A** (all five stalled, e.g. a fist pressing on something) |
| ESP32 DevKit + Wi-Fi | ~0.1 A | ~0.5 A peaks |
| PCA9685 logic | < 10 mA | < 10 mA |

**The servo regulator must deliver 5.0–6.0 V at ≥ 10 A continuous (≥ 15 A peak).**

| Regulator type | Rated current | Enough for 5 × MG995R? |
|---|---|---|
| LM2596 "3 A" buck module | ~2–3 A realistic | ❌ **No**: browns out as soon as 2–3 servos move together |
| XL4015 "5 A" buck module | ~4–5 A with a heatsink | ⚠️ Only for testing 1–2 servos at a time |
| 7805 / AMS1117 linear regulator | 1–1.5 A | ❌ **Never** for servos (overheats instantly) |
| 12 V→5 V/6 V buck rated **20 A / 300 W** | 15–20 A | ✅ Recommended |
| RC "UBEC/SBEC" **10 A+**, 5–6 V selectable | 10–15 A | ✅ Good, compact |

**Your regulator is an LM2596, so use two regulators:**

| Rail | Regulator | Feeds | Current |
|---|---|---|---|
| Logic rail | your **LM2596**, set to **5.0 V** | ESP32-C3 **5V** pin (the ESP32's own 3.3 V then feeds PCA9685 VCC) | < 0.5 A ✅ |
| Servo rail | **new** 5–6 V regulator, **≥ 10 A** (20 A/300 W buck or 10 A+ UBEC) | servo power bus → 5 × MG995R red/brown wires | up to ~12 A |

Both regulators take their input from the 12 V battery (through the fuse), and **all grounds are
connected together**. Separating the rails also keeps servo current spikes from resetting the
ESP32. **The new regulator is a purchase, so confirm with the team first.** Until you have it, test
**one servo at a time** from the LM2596 (set to 5.0 V).

**From the 12 V side:** 5 servos × 2.5 A × 6 V ≈ 75 W, about **7 A from a 12 V battery**
at full stall (buck efficiency ~90%). A small 12 V 1.2 Ah lead-acid or AA pack will sag hard.
Expect short runtimes and check the battery's maximum discharge current.

## 3. Rules that protect your parts (and you)

1. **Never connect 12 V to a servo, the PCA9685, or any ESP32 pin.** MG995R maximum is about 6–7 V.
2. **Never power servos from the ESP32's 3V3 or 5V/VIN pins**, or from a laptop USB port.
3. **ESP32 GPIOs are 3.3 V only.**
4. **Common ground:** regulator GND, PCA9685 GND, and ESP32 GND must be connected.
5. **Set the regulator output with a multimeter before connecting anything** (5.0 V to start).
6. **Use thick wire for the servo power bus:** at least **18 AWG (0.75 mm²)**, 16 AWG (1.5 mm²) preferred,
   from the regulator to the servo power bus. Thin jumper wires overheat at 10 A.
7. **Fuse the battery** (e.g. 10 A blade fuse on the 12 V line) and add a **power switch** on the
   servo rail. The switch is your **hardware emergency stop**: it works even if the software hangs.
8. **Keep fingers, hair, and loose cables clear** of the mechanism during tests. An MG995R
   at stall does not stop for a finger.

## 4. Wiring

```
 12 V battery ──[10 A fuse]──[switch]──► Regulator IN+ / IN−
                                           │ OUT+ 5.0–6.0 V (≥10 A)        │ OUT− (GND)
                                           ▼  thick wire (≥18 AWG)         ▼
                    ┌──────────── SERVO POWER BUS (terminal strip / Wago / bus bar) ─────────┐
                    │  + 1000–2200 µF / ≥16 V electrolytic across + and −  (mind polarity!)  │
                    │  red wires of servos 0–4 ◄── +            brown wires of servos 0–4 ◄── − │
                    └───────────────────────────────────────────────────────────────────────┘
                                                                     │ GND
 Laptop USB or LM2596 5.0 V (5V pin) ──► ESP32-C3                     │
                 3V3 ─────────► PCA9685 VCC                          │
                 GND ─────────► PCA9685 GND ◄─── COMMON GROUND ──────┘
                 GPIO6 (SDA)  ► PCA9685 SDA      ESP32-C3 defaults (config.h BOARD PINS).
                 GPIO7 (SCL)  ► PCA9685 SCL      Classic ESP32: GPIO21 / GPIO22.

 Servo SIGNAL wires (orange/yellow) → PCA9685 PWM pins:
   ch 0 = thumb · ch 1 = index · ch 2 = middle · ch 3 = ring · ch 4 = little
```

**ESP32-C3 pin rules.** Use **GPIO 6 (SDA) and 7 (SCL)** unless you already wired others. Then put
your pins in the BOARD PINS block of `esp32/include/config.h`. **Avoid GPIO 2, 8, 9** (strapping
pins; 9 is the BOOT button used as the emergency stop, 8 is the LED on SuperMini boards),
**12–17** (flash), and **18–19** (USB). Many tutorials put I2C on GPIO 8/9. On this project the build
**refuses to compile** if an I2C pin is the BOOT/e-stop pin, because pressing BOOT would corrupt I2C.

**Why the servo power goes to a separate bus, not through the PCA9685 V+ terminal.** Hobby
PCA9685 boards carry V+ to the 16 servo headers through thin PCB traces and a small
screw terminal. They are designed for small servos and a few amps, not 10 A+. Use the
PCA9685 for **signals only**. Plug each servo's 3-pin connector into its channel, but feed
power from the bus: cut or re-pin the red/brown wires to the bus, or use a servo power
distribution board. If you must use the V+ terminal for early tests, run **one servo at a
time** and feel the board for heat.

**Signal ground:** each servo's brown wire already goes to the common ground, so its signal
has a reference. Do not leave the PCA9685 GND unconnected from the bus.

**Powering the ESP32 without the laptop (demo):** use a separate small 5 V supply, or a second
5 V output into the DevKit **5V/VIN** pin. **Do not connect USB and VIN at the same time** unless
your board's schematic shows a protection diode.

**If there is no PCA9685** (servo signals straight to the ESP32): set `SERVO_DRIVER_GPIO` in
`config.h` and use GPIO **25, 26, 27, 32, 33**. MG995R signal inputs usually accept 3.3 V logic,
but **VERIFY** this on yours (some clones need ~4 V). Power still comes from the bus.

## 5. Bring-up procedure (in this order, do not skip steps)

1. **ESP32 alone on USB.** Flash the firmware (`docs/SETUP_GUIDE.md` step 7). The serial monitor shows the boot banner.
2. **Add PCA9685 logic only** (VCC from the ESP32 **3V3** pin, GND, SDA, SCL; **no servo power, no servos**). Run `status` in the serial console and expect `driver_ok=1`.
3. **Regulator alone:** set it to **5.0 V** with a multimeter, no load.
4. **Build the power bus** with the capacitor, fuse, and switch. Check polarity with the multimeter.
5. **Connect ONE servo with nothing attached to its horn.** Switch the servo power on. Use the
   calibration console to move it gently (`cal 0 1500`, `cal 0 1400`, …).
6. **Measure current** (multimeter in series on the 5 V line, 10 A range) while it moves and
   while you briefly stall the horn **with a tool, not your fingers**. Record it in `docs/PROGRESS_LOG.md`.
   If one servo stalls above about 3 A, stop and re-check the supply sizing.
7. Repeat for each servo. Then attach the tendons and **calibrate each finger** (SETUP_GUIDE step 9).
8. Only then set `HAND_CALIBRATED 1` and test gestures, starting with `pose` on the serial console.

## 6. Information we still need from you

- [x] Regulator: LM2596 (logic rail only). **Servo regulator ≥ 10 A still needed.**
- [ ] **Battery:** label (chemistry, voltage, capacity in Ah, max discharge current, BMS or not).
- [ ] **Servo driver board:** photo (both sides), especially chip markings.
- [ ] **ESP32-C3 board name** (SuperMini? DevKitM-1? XIAO?) and **which GPIOs SDA/SCL are wired to**.
- [ ] **Servos:** photo of one label, to confirm genuine TowerPro MG995R or a clone.
- [ ] **Hand mechanism:** photo or video of how each servo pulls its finger (tendons? horn length?
      return springs/elastics?).
- [ ] Do you have a multimeter that measures 10 A DC?
