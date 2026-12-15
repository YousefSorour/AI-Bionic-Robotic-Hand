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

async function getKey<T>(key: string): Promise<T | null> {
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

export function storageMode(): "upstash" | "memory" {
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
