import { library, actuatorKeys } from "./gesture-engine";
import type { CatalogStats, RemoteSignEntry } from "./types";

const META_KEY = "hand:catalog:meta_v1";
const BUCKET_KEYS = {
  core: "hand:catalog:bucket:core_v1",
  numbers: "hand:catalog:bucket:numbers_v1",
  alphabet: "hand:catalog:bucket:alphabet_v1",
  phrases: "hand:catalog:bucket:phrases_v1",
  unsupported: "hand:catalog:bucket:unsupported_v1",
} as const;

interface CatalogMeta {
  version: number;
  total_signs: number;
  executable_signs: number;
  unsupported_signs: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __bionicCatalogCache: Map<string, CacheEntry<unknown>> | undefined;
}

const CACHE_TTL_MS = 120_000;

function cacheMap(): Map<string, CacheEntry<unknown>> {
  if (!globalThis.__bionicCatalogCache) {
    globalThis.__bionicCatalogCache = new Map();
  }
  return globalThis.__bionicCatalogCache;
}

function getEdgeCfg(): { url: string; secret: string } | null {
  const url = (process.env.SUPABASE_KV_URL ?? "").trim();
  const secret = (process.env.SUPABASE_KV_SECRET ?? "").trim();
  return url && secret ? { url, secret } : null;
}

async function mgetRemoteKeys(keys: string[]): Promise<Record<string, unknown>> {
  const cfg = getEdgeCfg();
  if (!cfg || keys.length === 0) return {};

  const now = Date.now();
  const cache = cacheMap();
  const out: Record<string, unknown> = {};
  const missing: string[] = [];

  for (const k of keys) {
    const hit = cache.get(k);
    if (hit && hit.expiresAt > now) {
      out[k] = hit.value;
    } else {
      missing.push(k);
    }
  }

  if (missing.length === 0) return out;

  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-store-secret": cfg.secret,
      },
      body: JSON.stringify({ op: "mget", keys: missing }),
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return out;
    const data = (await res.json()) as { values?: Record<string, unknown> };
    const values = data.values ?? {};
    for (const k of missing) {
      if (values[k] !== undefined && values[k] !== null) {
        cache.set(k, { value: values[k], expiresAt: now + CACHE_TTL_MS });
        out[k] = values[k];
      }
    }
  } catch {
    // Gracefully degrade to local fallback if remote catalog fetch fails
  }

  return out;
}

function buildLocalFallbackEntries(): RemoteSignEntry[] {
  return library.gestures.map((g) => ({
    sign_id: g.gesture_id,
    category: "handshape",
    name_ar: g.name_ar,
    name_en: g.name_en,
    hand_requirement: g.keyframes.length > 1 ? "right_hand_sequence" : "right_hand_static",
    can_execute: true,
    handshape_summary: g.handshape,
    keywords: [g.name_ar.toLowerCase(), g.name_en.toLowerCase()],
    frames: g.keyframes.map((kf) => ({
      p: actuatorKeys.map((k) => kf.pose[k] ?? 0),
      move_ms: kf.move_ms,
      hold_ms: kf.hold_ms,
    })),
    alternative_sign_id: null,
    limitation_note_ar: g.mechanical_validation.notes ?? null,
    limitation_note_en: null,
  }));
}

function needsNumbersBucket(normalized: string): boolean {
  return /\d/.test(normalized) || /(صفر|واحد|اتنين|اثنين|تلات|ثلاث|اربع|أربع|خمس|ست|سبع|تمان|ثمان|تسع|عشر|zero|one|two|three|four|five|six|seven|eight|nine|ten)/i.test(normalized);
}

function needsAlphabetBucket(normalized: string): boolean {
  const toks = normalized.split(/\s+/).filter(Boolean);
  if (toks.some((t) => t.length === 1)) return true;
  return /(حرف|ابجد|أبجد|تهج|letter|spell|alphabet)/i.test(normalized);
}

export async function getRemoteCatalogStats(): Promise<CatalogStats> {
  const map = await mgetRemoteKeys([META_KEY]);
  const meta = map[META_KEY] as CatalogMeta | undefined;
  if (meta && typeof meta.total_signs === "number" && meta.total_signs > 0) {
    return {
      source: "supabase_remote",
      total_signs: meta.total_signs,
      executable_signs: meta.executable_signs ?? meta.total_signs,
      unsupported_signs: meta.unsupported_signs ?? 0,
    };
  }
  return {
    source: "local_fallback",
    total_signs: library.gestures.length,
    executable_signs: library.gestures.length,
    unsupported_signs: 0,
  };
}

export async function queryRemoteCatalogForText(normalizedText: string): Promise<{
  source: "supabase_remote" | "local_fallback";
  stats: CatalogStats;
  entries: RemoteSignEntry[];
  matched: RemoteSignEntry[];
}> {
  const keysToFetch: string[] = [META_KEY, BUCKET_KEYS.core, BUCKET_KEYS.phrases, BUCKET_KEYS.unsupported];
  if (needsNumbersBucket(normalizedText)) keysToFetch.push(BUCKET_KEYS.numbers);
  if (needsAlphabetBucket(normalizedText)) keysToFetch.push(BUCKET_KEYS.alphabet);

  const values = await mgetRemoteKeys(keysToFetch);
  const meta = values[META_KEY] as CatalogMeta | undefined;

  const collected: RemoteSignEntry[] = [];
  const seen = new Set<string>();
  for (const key of keysToFetch) {
    if (key === META_KEY) continue;
    const list = values[key];
    if (!Array.isArray(list)) continue;
    for (const item of list as RemoteSignEntry[]) {
      if (!item || typeof item.sign_id !== "string" || seen.has(item.sign_id)) continue;
      seen.add(item.sign_id);
      collected.push(item);
    }
  }

  if (collected.length === 0) {
    const fallback = buildLocalFallbackEntries();
    return {
      source: "local_fallback",
      stats: {
        source: "local_fallback",
        total_signs: fallback.length,
        executable_signs: fallback.length,
        unsupported_signs: 0,
      },
      entries: fallback,
      matched: scoreAndFilterMatches(fallback, normalizedText),
    };
  }

  const stats: CatalogStats = meta && typeof meta.total_signs === "number"
    ? {
        source: "supabase_remote",
        total_signs: meta.total_signs,
        executable_signs: meta.executable_signs ?? collected.filter((e) => e.can_execute).length,
        unsupported_signs: meta.unsupported_signs ?? collected.filter((e) => !e.can_execute).length,
      }
    : {
        source: "supabase_remote",
        total_signs: collected.length,
        executable_signs: collected.filter((e) => e.can_execute).length,
        unsupported_signs: collected.filter((e) => !e.can_execute).length,
      };

  const matched = scoreAndFilterMatches(collected, normalizedText);
  return { source: "supabase_remote", stats, entries: collected, matched };
}

export function scoreAndFilterMatches(entries: RemoteSignEntry[], normalizedText: string): RemoteSignEntry[] {
  const tokens = normalizedText.split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  const scored: { entry: RemoteSignEntry; score: number }[] = [];
  for (const entry of entries) {
    let score = 0;
    const kwSet = entry.keywords.map((k) => k.toLowerCase());
    for (const kw of kwSet) {
      if (!kw) continue;
      if (kw.includes(" ")) {
        if (normalizedText.includes(kw)) score += 12 + kw.split(" ").length * 2;
      } else if (tokens.includes(kw)) {
        score += 10;
      } else if (kw.length >= 3 && tokens.some((t) => t.includes(kw) || kw.includes(t))) {
        score += 4;
      }
    }
    if (score > 0) scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || (a.entry.can_execute === b.entry.can_execute ? 0 : a.entry.can_execute ? -1 : 1));
  return scored.slice(0, 35).map((s) => s.entry);
}
