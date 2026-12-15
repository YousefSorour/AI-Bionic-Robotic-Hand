import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("web gestures.json stays in sync with gesture_library/gestures.json", () => {
  const rootLib = readFileSync(resolve(process.cwd(), "../gesture_library/gestures.json"), "utf8");
  const webLib = readFileSync(resolve(process.cwd(), "src/data/gestures.json"), "utf8");
  assert.equal(JSON.stringify(JSON.parse(webLib)), JSON.stringify(JSON.parse(rootLib)));
});
