# Gesture Library

`gestures.json` is the single source of truth for what the hand can do and what
each gesture means. The backend validates it at startup and refuses to start if it
is inconsistent (unknown gesture references, out-of-range poses, unsafe speeds,
duplicate phrases...).

## Structure

- `actuators`: ordered list of servos. **The order is the order of `p` in device commands**
  and must match `ACTUATORS[]` in `esp32/include/config.h`.
- `rest_pose`: where the hand returns after every gesture (must match `REST_POSE` in firmware).
- `gestures`: physical handshapes. Each keyframe gives a `pose` in **flexion percent**
  (0 = open, 100 = closed) per actuator, a `move_ms` transition, and a `hold_ms` pause.
- `intents`: meanings. Each has trigger `phrases` (Arabic and English, matched as whole
  words after normalisation) and a `gesture_id`, or `null` plus `unsupported_reason_ar`
  if this hand cannot express it.

## Adding a gesture (checklist)

1. Add the handshape to `gestures` with `linguistic_validation.status: "unverified"` and
   `mechanical_validation.status: "untested"`.
2. Respect the limits: `move_ms` 150–5000, `hold_ms` ≤ 5000, ≤ 12 keyframes, total ≤ 20 s,
   and a full 0→100 % change needs `move_ms` ≥ 500 (proportionally less for smaller moves).
3. Link it from an intent, or add a new intent with phrases.
4. Run the backend tests (`docs/TESTING.md` §1). They load the real library.
5. Test it physically (`/do GESTURE_ID`), then update `mechanical_validation`.
6. Only after a qualified ESL signer or an authoritative source confirms it, set
   `linguistic_validation` to `verified` with `source` and `verified_by`.

**Never** mark a gesture verified because it "looks right" or because an AI suggested it.
