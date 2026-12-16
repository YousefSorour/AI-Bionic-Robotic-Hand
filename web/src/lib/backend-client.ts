// The website has no AI of its own: every message is interpreted by the Python
// FastAPI backend (POST /api/v1/interpret), the same pipeline the Telegram bot
// uses and the one ai_eval tests. This file only forwards text and checks that
// the answer has the expected shape. Anything unexpected fails closed: no motion.
//
// No "@/..." imports here so `node --experimental-strip-types` can run the tests.
import type { Interpretation, SignStep } from "./types";

// Above the backend's own LLM timeout (20 s) so a slow-but-valid answer still arrives.
export const BACKEND_TIMEOUT_MS = 30_000;

export type BackendErrorCode =
  | "backend_not_configured"
  | "backend_unreachable"
  | "backend_rejected"
  | "backend_bad_response";

export class BackendError extends Error {
  readonly code: BackendErrorCode;
  constructor(code: BackendErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface BackendConfig {
  url: string;
  apiKey: string;
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

/** Reads BACKEND_URL / BACKEND_API_KEY. The API key must not travel unencrypted over the internet. */
export function backendConfig(env: Record<string, string | undefined> = process.env): BackendConfig {
  const url = (env.BACKEND_URL ?? "").trim().replace(/\/+$/, "");
  const apiKey = (env.BACKEND_API_KEY ?? "").trim();
  if (!url || !apiKey) {
    throw new BackendError(
      "backend_not_configured",
      "Set BACKEND_URL and BACKEND_API_KEY so the website can reach the FastAPI backend."
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BackendError("backend_not_configured", `BACKEND_URL is not a valid URL: ${url}`);
  }
  const plainHttpOk = parsed.protocol === "http:" && isLocalHost(parsed.hostname);
  if (parsed.protocol !== "https:" && !plainHttpOk) {
    throw new BackendError(
      "backend_not_configured",
      "BACKEND_URL must use https:// (plain http:// is only allowed for localhost)."
    );
  }
  return { url, apiKey };
}

const STATUSES = new Set(["success", "unsupported", "ambiguous"]);
const METHODS = new Set(["rules", "llm", "none"]);
const LANGUAGES = new Set(["ar", "en", "unknown"]);

const isStr = (v: unknown): v is string => typeof v === "string";
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

function parseSign(v: unknown): SignStep | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  if (!isStr(s.intent_id) || !isStr(s.intent_label_ar) || !isStrOrNull(s.gesture_id)) return null;
  const reason = s.reason_ar ?? null;
  if (!isStrOrNull(reason)) return null;
  return { intent_id: s.intent_id, intent_label_ar: s.intent_label_ar, gesture_id: s.gesture_id, reason_ar: reason };
}

/** Strict shape check of the backend's Interpretation (backend/app/schemas/api.py). */
export function parseInterpretation(data: unknown): Interpretation {
  const bad = (what: string) => new BackendError("backend_bad_response", `Unexpected answer from backend (${what}).`);
  if (!data || typeof data !== "object") throw bad("not an object");
  const d = data as Record<string, unknown>;
  if (!isStr(d.status) || !STATUSES.has(d.status)) throw bad("status");
  if (!isStr(d.method) || !METHODS.has(d.method)) throw bad("method");
  if (!isStr(d.original_text) || !isStr(d.normalized_text) || !isStr(d.target_language)) throw bad("text fields");
  if (typeof d.confidence !== "number" || !(d.confidence >= 0 && d.confidence <= 1)) throw bad("confidence");
  if (!Array.isArray(d.signs)) throw bad("signs");
  const signs: SignStep[] = [];
  for (const raw of d.signs) {
    const sign = parseSign(raw);
    if (!sign) throw bad("sign entry");
    signs.push(sign);
  }
  for (const key of ["intent_id", "intent_label_ar", "normalized_meaning", "gesture_id", "reason", "reason_ar"]) {
    if (!isStrOrNull(d[key] ?? null)) throw bad(key);
  }
  const detected = Array.isArray(d.detected_intents) ? d.detected_intents.filter(isStr) : [];
  return {
    status: d.status as Interpretation["status"],
    original_text: d.original_text,
    normalized_text: d.normalized_text,
    language: (isStr(d.language) && LANGUAGES.has(d.language) ? d.language : "unknown") as Interpretation["language"],
    intent_id: (d.intent_id ?? null) as string | null,
    intent_label_ar: (d.intent_label_ar ?? null) as string | null,
    normalized_meaning: (d.normalized_meaning ?? null) as string | null,
    target_language: d.target_language,
    gesture_id: (d.gesture_id ?? null) as string | null,
    confidence: d.confidence,
    method: d.method as Interpretation["method"],
    reason: (d.reason ?? null) as string | null,
    reason_ar: (d.reason_ar ?? null) as string | null,
    detected_intents: detected,
    signs,
  };
}

/** Ask the FastAPI backend what a message means. Never moves anything itself. */
export async function interpretViaBackend(
  text: string,
  config: BackendConfig = backendConfig(),
  fetchImpl: typeof fetch = fetch
): Promise<Interpretation> {
  let res: Response;
  try {
    res = await fetchImpl(`${config.url}/api/v1/interpret`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": config.apiKey },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new BackendError("backend_unreachable", "The AI backend did not answer. Is the FastAPI server running?");
  }
  if (res.status === 401) {
    throw new BackendError("backend_rejected", "The AI backend refused the API key (BACKEND_API_KEY does not match).");
  }
  if (!res.ok) {
    throw new BackendError("backend_rejected", `The AI backend returned HTTP ${res.status}.`);
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new BackendError("backend_bad_response", "The AI backend sent an answer that is not JSON.");
  }
  return parseInterpretation(data);
}
