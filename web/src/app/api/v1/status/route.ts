import { NextResponse } from "next/server";
import { getConfiguredLLMProvider } from "@/lib/ai-agent";
import { isPasscodeRequired, requireControlPasscode } from "@/lib/auth";
import { library } from "@/lib/gesture-engine";
import { getRemoteCatalogStats } from "@/lib/sign-catalog";
import { getStatusSnapshot, storageMode } from "@/lib/store";

const OFFLINE_THRESHOLD_MS = 15000;

export async function GET(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  const { searchParams } = new URL(req.url);
  const commandId = searchParams.get("command_id");

  const [{ health, queue, events, commandStatus }, catalogStats] = await Promise.all([
    getStatusSnapshot(commandId),
    getRemoteCatalogStats(),
  ]);
  const now = Date.now();
  const lastSeenMs = health ? now - health.updated_at_ms : null;
  const online = lastSeenMs !== null && lastSeenMs <= OFFLINE_THRESHOLD_MS;

  const llmInfo = getConfiguredLLMProvider();

  return NextResponse.json({
    online,
    last_seen_ms: lastSeenMs,
    storage: storageMode(),
    passcode_required: isPasscodeRequired(),
    llm_configured: llmInfo.enabled,
    llm_provider: llmInfo.provider,
    catalog_stats: catalogStats,
    health,
    queue_length: queue.length,
    command_status: commandStatus,
    events,
    actuators: library.actuators,
    gestures: library.gestures.map((g) => ({
      gesture_id: g.gesture_id,
      name_ar: g.name_ar,
      name_en: g.name_en,
      handshape: g.handshape,
      linguistic_validation: g.linguistic_validation.status,
      mechanical_validation: g.mechanical_validation.status,
      target_pose: g.keyframes[g.keyframes.length - 1]?.pose ?? library.rest_pose,
    })),
    intents: library.intents.map((i) => ({
      intent_id: i.intent_id,
      label_ar: i.label_ar,
      label_en: i.label_en,
      gesture_id: i.gesture_id,
      phrases_ar: i.phrases.ar.slice(0, 3),
    })),
  });
}
