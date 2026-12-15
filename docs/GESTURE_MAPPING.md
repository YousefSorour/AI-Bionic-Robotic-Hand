# Actuator Mapping & Gesture Feasibility

## 1. Hardware: one MG995R per finger

| Servo / PCA9685 channel | Finger | `gestures.json` key | Motion |
|---|---|---|---|
| 0 | Thumb | `thumb` | flex (close) / extend (open) |
| 1 | Index | `index` | flex / extend |
| 2 | Middle | `middle` | flex / extend |
| 3 | Ring | `ring` | flex / extend |
| 4 | Little | `little` | flex / extend |

Positions are **flexion percent**: 0 = fully open, 100 = fully closed. Calibration on the ESP32
turns percent into each servo's real pulse width, so gestures don't change when a servo is replaced.

## 2. What five independent fingers can and cannot do

**Can:** any combination of fingers open or closed (32 binary combinations, plus partial bends).
That covers most static **handshapes**: counting 1–5, V, W, Y, L, the "I love you" shape,
thumbs-up/fist, and a flat hand.

**Cannot** (no actuator for it):
- **finger spreading** (abduction): V and open hand look narrow,
- **thumb opposition across the palm**: shapes where the thumb touches a fingertip (O, F, "OK") are at best approximate,
- **wrist and arm movement**: rotate, nod, wave, move to the forehead or chest,
- two-handed signs and facial expression (part of sign-language grammar).

So the honest claim is: *"the hand displays sign-language handshapes for a small vocabulary"*,
**not** *"the hand speaks Egyptian Sign Language"*.

## 3. Current vocabulary

| Meaning (intent) | Handshape (gesture) | Fingers T-I-M-R-L (0=open) | Linguistically verified |
|---|---|---|---|
| Greeting (السلام عليكم، مرحبا…) | `OPEN_HAND` | 0-0-0-0-0 | **NO**: real greetings involve arm movement; placeholder |
| Approval (تمام، كويس…) | `THUMB_UP` | 0-100-100-100-100 | **NO**: depends on wrist orientation |
| I love you (بحبك) | `ILY_SHAPE` | 0-0-100-100-0 | **NO**: this is the ASL handshape |
| Number 1 | `POINT_INDEX` | 100-0-100-100-100 | **NO** |
| Number 2 | `TWO_FINGERS` | 100-0-0-100-100 | **NO** |
| Number 3 | `THREE_FINGERS` | 100-0-0-0-100 | **NO**: sign languages differ (some use thumb+index+middle) |
| Number 4 | `FOUR_FINGERS` | 100-0-0-0-0 | **NO** |
| Number 5 | `OPEN_HAND` | 0-0-0-0-0 | **NO** |
| Thanks (شكراً) | none | n/a | needs hand/arm movement; recognised and explained |
| Yes / No | none | n/a | needs wrist movement; recognised and explained |

Test-only shapes with no meaning assigned: `FIST`, `L_SHAPE`, `Y_SHAPE`.

Shapes where the thumb folds **over** other fingers (fist, 1, 2, 3) use **two keyframes**: the fingers
close first, then the thumb. This prevents the thumb and fingers from colliding.

## 4. Mechanical notes

- **The MG995R is strong** (about 10 kg·cm). A misconfigured calibration can snap a tendon or a printed
  joint before you can react. Calibrate in small steps, and keep `min_us`/`max_us` inside the
  mechanical range. The firmware enforces a minimum of 500 ms for a full 0→100% move.
- **Return elastics/springs** let the firmware safely de-energise servos at the open rest pose
  (less heat and noise). Without them, fingers can flop when servos relax after 3 s idle.
- **Weight:** five MG995Rs weigh about 275 g. They usually sit in the forearm and pull the fingers
  through tendons. Route tendons through low-friction tubing (PTFE).
- **Possible upgrades** (ask before buying): a wrist-rotation servo would make thumbs-up orientation,
  yes/no, and some greetings possible. A thumb-rotation servo would allow opposition shapes (O, OK).

## 5. Validation workflow for each gesture

1. **Mechanical:** run it with `/do GESTURE_ID` (Telegram) or `pose …` (serial). Check there is no binding,
   collision, or servo buzzing. Set `mechanical_validation.status` to `tested` and add notes.
2. **Linguistic:** show the physical handshape (photo or video) to a qualified **Egyptian Sign Language** signer,
   or check an authoritative ESL source. ESL varies by region, so record who and where. Only then set
   `linguistic_validation` to `verified` with `source` and `verified_by`.
3. For the final demo, consider `REQUIRE_VALIDATED_GESTURES=true` so only verified signs run.
