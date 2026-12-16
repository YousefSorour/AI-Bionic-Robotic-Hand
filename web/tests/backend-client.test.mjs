// Tests for the website -> FastAPI connector. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  BackendError,
  backendConfig,
  interpretViaBackend,
  parseInterpretation,
} from "../src/lib/backend-client.ts";

const GOOD = {
  status: "success",
  original_text: "السلام عليكم",
  normalized_text: "السلام عليكم",
  language: "ar",
  intent_id: "GREETING",
  intent_label_ar: "تحية",
  normalized_meaning: "Greeting",
  target_language: "ESL",
  gesture_id: "OPEN_HAND",
  confidence: 1,
  method: "rules",
  reason: null,
  reason_ar: null,
  detected_intents: ["GREETING"],
  signs: [{ intent_id: "GREETING", intent_label_ar: "تحية", gesture_id: "OPEN_HAND", reason_ar: null }],
};
const CFG = { url: "http://127.0.0.1:8000", apiKey: "k" };

function fakeFetch(status, body, seen = {}) {
  return async (url, init) => {
    seen.url = url;
    seen.init = init;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

async function rejectsWith(promiseOrFn, code) {
  await assert.rejects(promiseOrFn, (e) => e instanceof BackendError && e.code === code);
}

test("config: missing URL or key is refused", () => {
  assert.throws(() => backendConfig({}), (e) => e.code === "backend_not_configured");
  assert.throws(() => backendConfig({ BACKEND_URL: "http://127.0.0.1:8000" }), (e) => e.code === "backend_not_configured");
});

test("config: plain http only for localhost, https anywhere", () => {
  assert.equal(backendConfig({ BACKEND_URL: "http://127.0.0.1:8000/", BACKEND_API_KEY: "k" }).url, "http://127.0.0.1:8000");
  assert.equal(backendConfig({ BACKEND_URL: "http://localhost:8000", BACKEND_API_KEY: "k" }).url, "http://localhost:8000");
  assert.equal(backendConfig({ BACKEND_URL: "https://ai.example.com", BACKEND_API_KEY: "k" }).url, "https://ai.example.com");
  assert.throws(() => backendConfig({ BACKEND_URL: "http://ai.example.com", BACKEND_API_KEY: "k" }), (e) => e.code === "backend_not_configured");
  assert.throws(() => backendConfig({ BACKEND_URL: "not a url", BACKEND_API_KEY: "k" }), (e) => e.code === "backend_not_configured");
});

test("sends text to /api/v1/interpret with the API key and returns the backend's answer", async () => {
  const seen = {};
  const r = await interpretViaBackend("السلام عليكم", CFG, fakeFetch(200, GOOD, seen));
  assert.equal(seen.url, "http://127.0.0.1:8000/api/v1/interpret");
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.headers["X-API-Key"], "k");
  assert.deepEqual(JSON.parse(seen.init.body), { text: "السلام عليكم" });
  assert.equal(r.status, "success");
  assert.deepEqual(r.signs.map((s) => s.gesture_id), ["OPEN_HAND"]);
});

test("backend errors never turn into motion", async () => {
  await rejectsWith(interpretViaBackend("x", CFG, fakeFetch(401, { detail: "nope" })), "backend_rejected");
  await rejectsWith(interpretViaBackend("x", CFG, fakeFetch(500, "boom")), "backend_rejected");
  await rejectsWith(interpretViaBackend("x", CFG, fakeFetch(200, "not json")), "backend_bad_response");
  const down = async () => { throw new TypeError("fetch failed"); };
  await rejectsWith(interpretViaBackend("x", CFG, down), "backend_unreachable");
});

test("malformed answers are rejected (fail closed)", () => {
  const bad = (patch) => () => parseInterpretation({ ...GOOD, ...patch });
  for (const patch of [
    { status: "maybe" },
    { method: "magic" },
    { confidence: 1.5 },
    { confidence: "high" },
    { signs: "OPEN_HAND" },
    { signs: [{ intent_id: "GREETING", intent_label_ar: "تحية", gesture_id: 42 }] },
    { reason_ar: 7 },
  ]) {
    assert.throws(bad(patch), (e) => e.code === "backend_bad_response", JSON.stringify(patch));
  }
  assert.throws(() => parseInterpretation(null), (e) => e.code === "backend_bad_response");
});

test("unsupported answers pass through unchanged (no signs to perform)", () => {
  const r = parseInterpretation({
    ...GOOD, status: "unsupported", intent_id: null, gesture_id: null, reason: "negation",
    reason_ar: "نفي", signs: [], detected_intents: ["APPROVAL"],
  });
  assert.equal(r.status, "unsupported");
  assert.equal(r.signs.length, 0);
});
