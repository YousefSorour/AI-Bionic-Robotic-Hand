import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "../../gesture_library/gestures.json");
const target = resolve(here, "../src/data/gestures.json");

if (existsSync(source)) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
  console.log("Synced gesture_library/gestures.json -> web/src/data/gestures.json");
} else if (!existsSync(target)) {
  throw new Error("Missing gesture_library/gestures.json and web/src/data/gestures.json");
}
