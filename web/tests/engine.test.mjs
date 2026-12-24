import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FINGER_SPECS } from "../src/lib/fingers.ts";
import { parseCustomFingerPose } from "../src/lib/finger-parser.ts";

test("web gestures.json stays in sync with gesture_library/gestures.json", () => {
  const rootLib = readFileSync(resolve(process.cwd(), "../gesture_library/gestures.json"), "utf8");
  const webLib = readFileSync(resolve(process.cwd(), "src/data/gestures.json"), "utf8");
  assert.equal(JSON.stringify(JSON.parse(webLib)), JSON.stringify(JSON.parse(rootLib)));
});

test("actuators & FINGER_SPECS strictly follow right-hand order [thumb, index, middle, ring, little]", () => {
  const expectedKeys = ["thumb", "index", "middle", "ring", "little"];
  const expectedChannels = ["CH2", "CH1", "CH3", "CH4", "CH0"];

  assert.deepEqual(
    FINGER_SPECS.map((f) => f.key),
    expectedKeys
  );
  assert.deepEqual(
    FINGER_SPECS.map((f) => f.index),
    [0, 1, 2, 3, 4]
  );
  assert.deepEqual(
    FINGER_SPECS.map((f) => f.channel),
    expectedChannels
  );

  const lib = JSON.parse(readFileSync(resolve(process.cwd(), "src/data/gestures.json"), "utf8"));
  assert.deepEqual(
    lib.actuators.map((a) => a.key),
    expectedKeys
  );
});

test("all gesture keyframes strictly use discrete {0, 50, 100} and distinct valid right-hand poses", () => {
  const lib = JSON.parse(readFileSync(resolve(process.cwd(), "src/data/gestures.json"), "utf8"));
  const allowedLevels = new Set([0, 50, 100]);
  const finalPoses = new Map();

  for (const g of lib.gestures) {
    assert.ok(g.keyframes.length >= 1, `${g.gesture_id} must have keyframes`);
    for (const kf of g.keyframes) {
      for (const key of ["thumb", "index", "middle", "ring", "little"]) {
        assert.ok(allowedLevels.has(kf.pose[key]), `${g.gesture_id}.${key}=${kf.pose[key]} must be 0, 50, or 100`);
      }
    }
    const last = g.keyframes[g.keyframes.length - 1].pose;
    const sig = `${last.thumb}-${last.index}-${last.middle}-${last.ring}-${last.little}`;
    assert.ok(!finalPoses.has(sig), `Duplicate final pose ${sig} for ${g.gesture_id} and ${finalPoses.get(sig)}`);
    finalPoses.set(sig, g.gesture_id);
  }

  const byId = new Map(lib.gestures.map((g) => [g.gesture_id, g.keyframes[g.keyframes.length - 1].pose]));
  assert.deepEqual(byId.get("OPEN_HAND"), { thumb: 0, index: 0, middle: 0, ring: 0, little: 0 });
  assert.deepEqual(byId.get("FIST"), { thumb: 100, index: 100, middle: 100, ring: 100, little: 100 });
  assert.deepEqual(byId.get("THUMB_UP"), { thumb: 0, index: 100, middle: 100, ring: 100, little: 100 });
  assert.deepEqual(byId.get("POINT_INDEX"), { thumb: 100, index: 0, middle: 100, ring: 100, little: 100 });
  assert.deepEqual(byId.get("PINKY_ONLY"), { thumb: 100, index: 100, middle: 100, ring: 100, little: 0 });
  assert.deepEqual(byId.get("FOUR_FINGERS"), { thumb: 100, index: 0, middle: 0, ring: 0, little: 0 });
});

test("parseCustomFingerPose handles natural Arabic & English individual finger commands", () => {
  const ar = parseCustomFingerPose("عايزك تفتح الصباع الأول وتقفل الثاني والثالث، وتفتح الرابع والخامس.");
  assert.ok(ar && !ar.caution);
  assert.deepEqual(ar.pose, [0, 100, 100, 0, 0]);

  const exceptTest = parseCustomFingerPose("اقفل كل الصوابع ماعدا السبابة");
  assert.ok(exceptTest && !exceptTest.caution);
  assert.deepEqual(exceptTest.pose, [100, 0, 100, 100, 100]);

  const en = parseCustomFingerPose("open thumb and pinky, close index, middle and ring");
  assert.ok(en && !en.caution);
  assert.deepEqual(en.pose, [0, 100, 100, 100, 0]);

  const neg = parseCustomFingerPose("متقفلش الصباع الأول");
  assert.ok(neg && neg.caution === "negation");
});
