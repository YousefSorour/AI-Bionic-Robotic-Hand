# Actuator Mapping & Gesture Feasibility

## 1. The constraint

Three servos cannot drive five fingers independently. A human hand has more than
20 degrees of freedom, plus a wrist and an arm. Many signs also need **movement,
location, orientation, two hands, and facial expression**. This prototype can show
**static handshapes**, plus finger open/close sequences. It **cannot**:

- move the wrist (rotate, nod, wave) or the arm,
- touch a location on the body (forehead, chest),
- spread or cross fingers sideways,
- produce two-handed signs or facial grammar.

So the honest claim for the demo is: *"the hand displays a small set of
sign-language-inspired handshapes for a limited vocabulary"*, not *"the hand speaks
Egyptian Sign Language"*.

## 2. Candidate mappings

In the tables, each servo either extends (E) or flexes (F) its finger group.

### Option A (recommended): thumb / index / middle+ring+little coupled

| Thumb | Index | M+R+L | Handshape | In library |
|---|---|---|---|---|
| E | E | E | open hand (5) | `OPEN_HAND` |
| F | F | F | fist | `FIST` |
| F | E | F | index point (1) | `POINT_INDEX` |
| E | F | F | thumb out ("thumbs up" if the wrist is vertical) | `THUMB_UP` |
| E | E | F | L-shape | `L_SHAPE` |
| F | E | E | four fingers, thumb tucked (4 / B-like) | `FOUR_FINGERS` |
| F | F | E | index bent, three fingers up (OK/F-like **only if** thumb meets index) | needs mechanical test |
| E | F | E | unusual, little use | — |

**Why this option:** the index finger is the most-used independent finger in
handshapes (pointing, numbers, the "1" shape). The middle, ring and little fingers
often move together. Coupling them is also mechanically simple: one servo pulls three
tendons, though it needs about three times the force (see Section 4).

### Option B: thumb / index+middle / ring+little

Gains the **V / "2"** shape (index+middle up, others down). Loses the **"1"**
shape (index alone). Yields the same count of 8 combinations, but a different set.

### Option C: three independent fingers (thumb, index, middle), ring+little fixed

Gives finer control of the first three fingers, but ring and little cannot move.
With them fixed open, a fist is impossible; with them fixed closed, an open hand is
impossible. **Not recommended.**

**Decision: Option A, provisionally.** It depends on how the hand is actually built.
If the tendons are already routed differently, we adapt the mapping rather than
rebuild the hand. Only the `actuators` list in `gestures.json`, `ACTUATORS[]` in
`config.h`, and the keyframes change. The software is mapping-agnostic.

## 3. Vocabulary status

| Meaning (intent) | Gesture | Physically possible | Linguistically verified |
|---|---|---|---|
| Greeting (السلام عليكم، مرحبا…) | `OPEN_HAND` | yes | **NO**: real greetings involve arm motion; placeholder |
| Approval (تمام، كويس…) | `THUMB_UP` | yes (orientation depends on wrist) | **NO** |
| Number 1 | `POINT_INDEX` | yes | **NO** |
| Number 4 | `FOUR_FINGERS` | yes | **NO** |
| Number 5 | `OPEN_HAND` | yes | **NO** |
| Thanks (شكراً) | none | **no**: needs hand/arm movement | n/a, the bot explains why |
| Yes / No | none | **no**: needs wrist motion | n/a, the bot explains why |
| Number 2 | none | **no** with Option A (yes with Option B) | n/a |

The intents marked "none" are recognised on purpose. The user gets an
explanation instead of a generic "not found", and the system never substitutes a
wrong sign.

## 4. Mechanical notes and suggested improvements

- **Force on the coupled servo.** Pulling three fingers needs roughly three times the
  tendon force of one finger. An SG90 (about 1.8 kg·cm, so about 0.36 kg of force at a
  5 cm horn radius) may struggle. Use a **short horn radius** (more force, less travel),
  low-friction tendon routing (PTFE tube), and **return elastics** so servos only pull
  in one direction.
- **Return springs/elastics** let the firmware safely relax servos at the open rest
  pose. Without them, fingers flop when the servos de-energise. The firmware
  assumes the hand returns to open when relaxed.
- **Upgrade path, if the team approves purchases:**
  - MG90S (metal-gear, same size, about 2.2 kg·cm) for the coupled group.
  - Two more servos for 5 independent fingers. The PCA9685 has 16 channels, so no
    other electronics change.
  - A wrist rotation servo would make "thumbs up", "yes", and some greetings possible.
  - Larger servos (e.g. MG996R) need their own higher-current 5–6 V supply.

## 5. Validation workflow for each gesture

1. **Mechanical:** run it with `/do GESTURE_ID` or `pose` on the serial console.
   Check there is no binding, collision, or servo buzzing. Set
   `mechanical_validation.status` to `tested` and add notes.
2. **Linguistic:** show the physical handshape (photo/video) to a qualified ESL
   signer, or check it against an authoritative ESL dictionary (e.g. Egypt's
   national sign-language dictionary when it is published). ESL varies by region,
   so record the source. Only then set `linguistic_validation.status` to `verified`
   and fill in `source` and `verified_by`.
3. For the final demo, set `REQUIRE_VALIDATED_GESTURES=true` so only verified gestures run.
