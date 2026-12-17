import { Redis } from "@upstash/redis";
import type { ActivityEvent, CommandStatus, DeviceCommand, StoredHealth } from "./types";

interface MemEntry {
  value: unknown;
  expiresAt: number | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __bionicHandMemStore: Map<string, MemEntry> | undefined;
}

function memMap(): Map<string, MemEntry> {
  if (!globalThis.__bionicHandMemStore) {
    globalThis.__bionicHandMemStore = new Map<string, MemEntry>();
  }
  return globalThis.__bionicHandMemStore;
}

let _redis: Redis | null | undefined;
function getRedis(): Redis | null {
  if (_redis !== undefined) return _redis;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    _redis = Redis.fromEnv();
  } else {
    _redis = null;
  }
  return _redis;
}

function getSupabaseEdgeCfg(): { url: string; secret: string } | null {
  const url = (process.env.SUPABASE_KV_URL ?? "").trim();
  const secret = (process.env.SUPABASE_KV_SECRET ?? "").trim();
  return url && secret ? { url, secret } : null;
}

function getSupabaseRestCfg(): { url: string; serviceKey: string } | null {
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  return url && serviceKey ? { url, serviceKey } : null;
}

async function callSupabaseEdge<T>(payload: Record<string, unknown>): Promise<T> {
  const cfg = getSupabaseEdgeCfg()!;
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-store-secret": cfg.secret,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    throw new Error(`Supabase KV error (${res.status})`);
  }
  return (await res.json()) as T;
}

async function getKey<T>(key: string): Promise<T | null> {
  if (getSupabaseEdgeCfg()) {
    const res = await callSupabaseEdge<{ value: T | null }>({ op: "get", key });
    return res.value ?? null;
  }
  const rest = getSupabaseRestCfg();
  if (rest) {
    const encoded = encodeURIComponent(key);
    const res = await fetch(`${rest.url}/rest/v1/hand_kv?key=eq.${encoded}&select=value,expires_at`, {
      headers: { apikey: rest.serviceKey, Authorization: `Bearer ${rest.serviceKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Supabase REST GET failed (${res.status})`);
    const rows = (await res.json()) as { value: T; expires_at: string | null }[];
    if (!rows.length) return null;
    if (rows[0].expires_at && new Date(rows[0].expires_at).getTime() <= Date.now()) {
      await delKey(key);
      return null;
    }
    return rows[0].value ?? null;
  }
  const redis = getRedis();
  if (redis) {
    return (await redis.get<T>(key)) ?? null;
  }
  const entry = memMap().get(key);
  if (!entry) return null;
  if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
    memMap().delete(key);
    return null;
  }
  return entry.value as T;
}

async function setKey<T>(key: string, value: T, exSeconds?: number): Promise<void> {
  if (getSupabaseEdgeCfg()) {
    await callSupabaseEdge({ op: "set", key, value, ex_seconds: exSeconds });
    return;
  }
  const rest = getSupabaseRestCfg();
  if (rest) {
    const expiresAt = exSeconds ? new Date(Date.now() + exSeconds * 1000).toISOString() : null;
    const res = await fetch(`${rest.url}/rest/v1/hand_kv`, {
      method: "POST",
      headers: {
        apikey: rest.serviceKey,
        Authorization: `Bearer ${rest.serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({ key, value, expires_at: expiresAt, updated_at: new Date().toISOString() }),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Supabase REST SET failed (${res.status})`);
    return;
  }
  const redis = getRedis();
  if (redis) {
    if (exSeconds) await redis.set(key, value, { ex: exSeconds });
    else await redis.set(key, value);
    return;
  }
  memMap().set(key, {
    value,
    expiresAt: exSeconds ? Date.now() + exSeconds * 1000 : null,
  });
}

async function delKey(key: string): Promise<void> {
  if (getSupabaseEdgeCfg()) {
    await callSupabaseEdge({ op: "del", key });
    return;
  }
  const rest = getSupabaseRestCfg();
  if (rest) {
    const encoded = encodeURIComponent(key);
    const res = await fetch(`${rest.url}/rest/v1/hand_kv?key=eq.${encoded}`, {
      method: "DELETE",
      headers: { apikey: rest.serviceKey, Authorization: `Bearer ${rest.serviceKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`Supabase REST DEL failed (${res.status})`);
    return;
  }
  const redis = getRedis();
  if (redis) {
    await redis.del(key);
    return;
  }
  memMap().delete(key);
}

const KEY_HEALTH = "hand:health";
const KEY_QUEUE = "hand:queue";
const KEY_STOP = "hand:stop";
const KEY_RESET = "hand:reset";
const KEY_EVENTS = "hand:events";

export function storageMode(): "supabase" | "upstash" | "memory" {
  if (getSupabaseEdgeCfg() || getSupabaseRestCfg()) return "supabase";
  return getRedis() ? "upstash" : "memory";
}

export async function saveHealth(health: StoredHealth): Promise<void> {
  await setKey(KEY_HEALTH, health, 120);
}

export async function getHealth(): Promise<StoredHealth | null> {
  return getKey<StoredHealth>(KEY_HEALTH);
}

export async function saveCommandStatus(status: CommandStatus): Promise<void> {
  await setKey(`hand:cmd:${status.command_id}`, status, 300);
}

export async function getCommandStatus(commandId: string): Promise<CommandStatus | null> {
  return getKey<CommandStatus>(`hand:cmd:${commandId}`);
}

export async function getQueue(): Promise<DeviceCommand[]> {
  return (await getKey<DeviceCommand[]>(KEY_QUEUE)) ?? [];
}

export async function enqueueCommands(commands: DeviceCommand[]): Promise<void> {
  const existing = await getQueue();
  const merged = [...existing, ...commands].slice(0, 8);
  await setKey(KEY_QUEUE, merged, 60);
  for (const cmd of commands) {
    await saveCommandStatus({ command_id: cmd.command_id, status: "accepted", error: null });
  }
}

export async function popNextCommand(): Promise<DeviceCommand | null> {
  const queue = await getQueue();
  if (queue.length === 0) return null;
  const [next, ...rest] = queue;
  if (rest.length > 0) await setKey(KEY_QUEUE, rest, 60);
  else await delKey(KEY_QUEUE);
  return next;
}

export async function clearQueue(): Promise<void> {
  await delKey(KEY_QUEUE);
}

export async function requestStop(): Promise<void> {
  await delKey(KEY_QUEUE);
  await setKey(KEY_STOP, true, 15);
}

export async function consumeStop(): Promise<boolean> {
  const flag = await getKey<boolean>(KEY_STOP);
  if (flag) await delKey(KEY_STOP);
  return Boolean(flag);
}

export async function requestReset(): Promise<void> {
  await setKey(KEY_RESET, true, 15);
}

export async function consumeReset(): Promise<boolean> {
  const flag = await getKey<boolean>(KEY_RESET);
  if (flag) await delKey(KEY_RESET);
  return Boolean(flag);
}

export async function appendEvent(kind: ActivityEvent["kind"], summary: string): Promise<void> {
  const prev = (await getKey<ActivityEvent[]>(KEY_EVENTS)) ?? [];
  const next: ActivityEvent[] = [{ ts: Date.now(), kind, summary }, ...prev].slice(0, 15);
  await setKey(KEY_EVENTS, next, 3600);
}

export async function getEvents(): Promise<ActivityEvent[]> {
  return (await getKey<ActivityEvent[]>(KEY_EVENTS)) ?? [];
}

export async function syncDeviceTick(params: {
  health: StoredHealth;
  commandStatuses: CommandStatus[];
  wantPop: boolean;
}): Promise<{ stop: boolean; reset: boolean; command: DeviceCommand | null }> {
  if (getSupabaseEdgeCfg()) {
    return callSupabaseEdge<{ stop: boolean; reset: boolean; command: DeviceCommand | null }>({
      op: "sync_tick",
      health: params.health,
      command_statuses: params.commandStatuses,
      want_pop: params.wantPop,
    });
  }

  let abortClearQueue = false;
  const writes: Promise<unknown>[] = [saveHealth(params.health)];
  for (const cs of params.commandStatuses) {
    writes.push(saveCommandStatus(cs));
    if (cs.status === "aborted" || cs.status === "failed") abortClearQueue = true;
  }
  await Promise.all(writes);
  if (abortClearQueue) await clearQueue();

  if (await consumeStop()) {
    await appendEvent("stop", "Emergency stop delivered to ESP32");
    return { stop: true, reset: false, command: null };
  }
  if (await consumeReset()) {
    await appendEvent("reset", "Reset delivered to ESP32");
    return { stop: false, reset: true, command: null };
  }
  const command = params.wantPop && !abortClearQueue ? await popNextCommand() : null;
  return { stop: false, reset: false, command };
}

export async function getStatusSnapshot(commandId: string | null): Promise<{
  health: StoredHealth | null;
  queue: DeviceCommand[];
  events: ActivityEvent[];
  commandStatus: CommandStatus | null;
}> {
  if (getSupabaseEdgeCfg()) {
    const keys = [KEY_HEALTH, KEY_QUEUE, KEY_EVENTS];
    if (commandId) keys.push(`hand:cmd:${commandId}`);
    const res = await callSupabaseEdge<{ values: Record<string, unknown> }>({ op: "mget", keys });
    const vals = res.values ?? {};
    return {
      health: (vals[KEY_HEALTH] as StoredHealth | null) ?? null,
      queue: Array.isArray(vals[KEY_QUEUE]) ? (vals[KEY_QUEUE] as DeviceCommand[]) : [],
      events: Array.isArray(vals[KEY_EVENTS]) ? (vals[KEY_EVENTS] as ActivityEvent[]) : [],
      commandStatus: commandId ? ((vals[`hand:cmd:${commandId}`] as CommandStatus | null) ?? null) : null,
    };
  }
  const [health, queue, events, commandStatus] = await Promise.all([
    getHealth(),
    getQueue(),
    getEvents(),
    commandId ? getCommandStatus(commandId) : Promise.resolve(null),
  ]);
  return { health, queue, events, commandStatus };
}
