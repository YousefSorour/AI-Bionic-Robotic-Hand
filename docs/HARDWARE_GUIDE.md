# Hardware Guide

> **Status: NOTHING here has been verified on your physical parts yet.**
> Every value marked **VERIFY** is an assumption until we have the exact part
> numbers or photos (see the checklist at the end). Do not wire the servo power
> rail until Section 4 is complete.

## 1. Components and what we know about them

| Component | What we assume | Confidence | Why it matters |
|---|---|---|---|
| ESP32 board | Generic ESP32-WROOM-32 DevKit (30/38-pin), `board = esp32dev` | **VERIFY** | Pin numbers (I2C 21/22, BOOT button GPIO0, LED GPIO2) and the 5V/VIN input circuit differ between boards |
| 3 × blue servos | TowerPro SG90 or a clone | **VERIFY** | Clones vary in pulse range, torque and current |
| Servo driver board | PCA9685 16-channel I2C board (the most common "servo driver board") | **VERIFY** | If it is something else, the firmware driver changes (`SERVO_DRIVER` in `esp32/include/config.h`) |
| 12 V battery | Unknown chemistry and capacity | **VERIFY** | Determines charging, protection, runtime, and the converter we need |

### SG90 (sources disagree — do not treat any one number as your part)

Checked 2026-12-08. The blue servos in the lab are **not confirmed** to be genuine TowerPro SG90s. Specs below are what published sources actually say. They do not all agree.

**Tower Pro product page, SG90 Analog** ([towerpro.com.tw/product/sg90-analog](https://towerpro.com.tw/product/sg90-analog/)):

- Operating voltage printed in the specification list: **4.8 V only**. No 6 V rating on that page.
- Stall torque: **1.8 kg·cm at 4.8 V**.
- Speed in that same list: **0.12 s / 60° at 4.8 V**. The product table on the same page says **0.1 s / 60°**. The page contradicts itself. No current figure.

**Tower Pro, SG90 Digital** ([towerpro.com.tw/product/sg90-7](https://towerpro.com.tw/product/sg90-7/)): speed **0.1 s / 60° at 4.8 V**, voltage still listed as 4.8 V. A 2021 reply from the site admin (a comment, not a datasheet) says operation current is about **0.5–2 A** and that **4.8–6 V is fine**. We do not design to a comment.

**Distributor sheets for parts sold as "SG90"** (these are not Tower Pro documents, and clones use the same name):

- One sheet (Kjell / Luxorparts 87897): 4.8–6 V, 1.8 kg·cm and 0.12 s/60° at 4.8 V, 2.4 kg·cm and 0.10 s/60° at 6 V, **current max < 600 mA**, pulse 1–2 ms.
- Another sheet (Keyestudio-style): stall torque only **1.3 kg·cm at 4.8 V**, no-load current about 200 mA, **stall current ≤ 850 mA at 4.8 V**, pulse 500–2500 µs.

**What we will do until the servo label is photographed:**

- Regulate the servo rail to **5.0 V, measured with a multimeter before anything is connected**. 5.0 V is slightly above the printed Tower Pro 4.8 V line and inside the 4.8–6 V range on distributor sheets. **Do not set the converter to 6 V.**
- Control signal: **50 Hz**. Start calibration inside **1000–2000 µs**. The firmware hard-clamps the calibration console to 500–2500 µs. Endpoints differ per unit, so each servo is calibrated.
- Size the 5 V supply for **≥ 3 A continuous**. That covers three servos at the higher published clone stall (~0.85 A) with some margin. It does **not** cover 2 A × 3 if the manufacturer comment is literal. **Measure** one servo moving and stalled (Section 6) before running all three together.

### PCA9685 board (Adafruit-style breakout)

- **VCC** = chip logic supply (2.3–5.5 V). Connect to the ESP32 **3V3** pin so the I2C pull-ups and outputs are 3.3 V logic.
- **V+** (green screw terminal) = **servo power only**, separate from logic. For this project that rail is **5.0 V measured**, not 6 V and never 12 V.
- I2C address **0x40** with no address jumpers soldered.
- **OE** (output enable) is active-low and pulled low on the board, so you can leave it unconnected.
- NXP PCA9685 datasheet (Rev. 4, 16 April 2015): supply **2.3–5.5 V**. At power-on the LED outputs default to **logic LOW**, which is not the same as the "full off" register bit and is not high-impedance. Typical hobby boards pull **OE** low, so outputs are enabled. Our firmware writes the full-off bit (`setPWM(ch, 0, 4096)`) at boot and on emergency stop, so servos should sit with **no pulses**. Connect servo power only after `driver_ok=1`. Some boards still twitch at the moment V+ is applied; that is why bring-up starts with the horn off.

## 2. Power budget

| Load | Typical | Worst case (design for this) |
|---|---|---|
| 3 × SG90 moving | ~0.2 A each no-load on one clone sheet; unknown on ours | **~2.6 A** if each stalls at 0.85 A (highest clone-sheet figure). A Tower Pro comment claims up to ~2 A each — **unverified**, so measure |
| ESP32 DevKit with Wi-Fi | ~100 mA | **~0.5 A** short peaks during radio transmit |
| PCA9685 logic | < 10 mA | < 10 mA |

**Design target for the servo rail: 5.0 V (multimeter, unloaded, before connecting the board) at ≥ 3 A continuous.**
A rail that sags under stall current causes servo jitter and, if it is shared with the
ESP32, brown-out resets in the middle of a gesture. If the measured stall current of one servo is above about 0.8 A, stop and resize the supply before connecting the other two.

## 3. Rules that protect your parts

1. **Never connect 12 V to a servo, the PCA9685 V+ terminal, the PCA9685 VCC pin, or any ESP32 pin.** The strictest published SG90 rating is 4.8 V; several distributor sheets allow up to 6 V. Until the exact servo is identified, the servo rail stays at **5.0 V measured**. 12 V destroys these parts.
2. **Never power the servos from the ESP32's 3V3 or 5V/VIN pins.** The ESP32's regulator and the USB port cannot supply servo stall currents.
3. **ESP32 GPIOs are 3.3 V only.** Nothing above 3.3 V may reach a GPIO.
4. **All grounds must be connected together**: battery/buck GND, PCA9685 GND, ESP32 GND. Without a common ground the PWM signal has no reference, and servos twitch randomly.
5. **Check polarity twice** on the buck output, the V+ terminal and the capacitor. Reversed polarity destroys servos and electrolytic capacitors.
6. **Set the buck converter's output with a multimeter before connecting anything to it.** Adjustable modules often ship set to a random voltage.

## 4. Recommended power architecture

```
 12 V battery ──[fuse 3–5 A]──[switch]──► Buck converter 12V→5V (≥3 A cont.)
                                               │ 5.0 V          │ GND
                                               ▼                ▼
                                   PCA9685 V+ terminal    PCA9685 GND terminal ──┐
                                   + 470–1000 µF / ≥10 V  capacitor across V+/GND│
                                                                                 │
 Laptop USB ──► ESP32 DevKit (powered by USB during development)                 │
                 3V3 ──► PCA9685 VCC                                             │
                 GND ──► PCA9685 GND ◄── COMMON GROUND ──────────────────────────┘
                 GPIO21 (SDA) ──► PCA9685 SDA
                 GPIO22 (SCL) ──► PCA9685 SCL

 Servo connectors on PCA9685 channels 0 (thumb), 1 (index), 2 (others):
   brown/black = GND, red = V+, orange/yellow = signal (PWM)
```

**Buck converter choice.** Pick a module rated **≥ 3 A continuous at 5 V** with real
margin, e.g. an XL4015-based "5 A" module or a 5 V / 3 A+ UBEC (the type used in
RC models). Small LM2596 modules are often marketed as 3 A but in practice handle
about 2 A without a heatsink, which is marginal for three stalled servos.
**Ask before buying**: we will pick the exact module together once the battery is identified.

**Bulk capacitor.** A 470–1000 µF electrolytic (16 V rating recommended) across V+
and GND at the PCA9685 terminal absorbs the current spikes when servos start moving.
Many PCA9685 boards have a footprint for it. **Mind the polarity stripe (−).**

**Fuse and switch.** A fuse at the battery protects against shorts. A battery can
deliver far more current than a wire can survive. A physical switch on the servo
rail is your **hardware emergency stop**: it cuts servo power no matter what the
software is doing.

**Powering the ESP32 from the battery later (untethered demo).** Use the same 5 V
rail (or a second small buck) into the DevKit's **5V/VIN** pin. **Do not connect USB
and VIN at the same time** until you have checked your board's schematic: some
boards lack the diode that prevents back-feeding your laptop's USB port.

**About the 12 V battery.** It is usable through the buck converter. Tell us its type:
- **Lead-acid (SLA) 12 V**: robust, heavy, needs an SLA charger.
- **Li-ion/LiPo "12 V" (3S, 9.0–12.6 V)**: needs a BMS / low-voltage cutoff. Over-discharging below about 3.0 V per cell permanently damages it.
- **8 × AA pack**: fine for short demos.

A **5–6 V source** (4 × NiMH AA = 4.8 V, or a 5 V / 3 A wall adapter for bench work)
avoids the converter entirely. Consider this for bench calibration.

## 5. Signal wiring alternatives

If the "servo driver board" turns out **not** to be a PCA9685, the firmware also
supports servos wired directly to ESP32 GPIOs (`SERVO_DRIVER_GPIO` in `config.h`) using
the ESP32's LEDC PWM hardware. Use output-capable pins that are not strapping or
flash pins, e.g. **GPIO 25, 26, 27**. Servo **power** still comes from the 5 V buck,
never from the ESP32, and grounds must still be common.

## 6. Bring-up procedure (do it in this order)

1. **ESP32 alone on USB.** Flash the firmware (see `docs/TESTING.md`). The serial monitor should show the boot banner.
2. **Add the PCA9685 logic only** (VCC/GND/SDA/SCL, **no V+ power, no servos**). Run `status` in the serial console: you should see `driver_ok=1`. If it shows `driver_ok=0`, check the wiring before continuing.
3. **Set the buck converter to 5.0 V** with a multimeter, with no load attached.
4. **Connect V+ and GND to the PCA9685 terminal** (capacitor fitted, common ground checked). Still no servos.
5. **Connect ONE servo, with no horn or linkage attached.** Use the calibration console (`docs/TESTING.md`) to sweep it gently. Listen for buzzing at the ends.
6. **Measure current** (multimeter in series on the 5 V line, 10 A range) while the servo moves and while you gently stall the horn with your fingers. Record the values in `docs/PROGRESS_LOG.md`.
7. Repeat for each servo, then attach the mechanism and calibrate each actuator's open/closed pulses.

## 7. Information we still need from you

- [ ] Photo of the ESP32 board (both sides) and any text on the metal module can.
- [ ] Photo of the servo driver board (both sides), especially chip markings and labels.
- [ ] Photo or label of the servos (exact model text).
- [ ] Battery label: chemistry, voltage, capacity (mAh/Ah), and whether it has a BMS.
- [ ] Photos or a video of the mechanical hand: how tendons, linkages, or gears connect each servo to the fingers.
- [ ] Do you have a multimeter? A 5 V / 3 A wall adapter?
