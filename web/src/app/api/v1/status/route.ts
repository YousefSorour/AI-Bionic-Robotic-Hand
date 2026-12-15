import { NextResponse } from "next/server";
import { isPasscodeRequired, requireControlPasscode } from "@/lib/auth";
import { library } from "@/lib/gesture-engine";
import { getCommandStatus, getEvents, getHealth, getQueue, storageMode } from "@/lib/store";

const OFFLINE_THRESHOLD_MS = 6000;

export async function GET(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  const { searchParams } = new URL(req.url);
  const commandId = searchParams.get("command_id");

  const health = await getHealth();
  const now = Date.now();
  const lastSeenMs = health ? now - health.updated_at_ms : null;
  const online = lastSeenMs !== null && lastSeenMs <= OFFLINE_THRESHOLD_MS;

  const commandStatus = commandId ? await getCommandStatus(commandId) : null;
  const queue = await getQueue();
  const events = await getEvents();

  return NextResponse.json({
    online,
    last_seen_ms: lastSeenMs,
    storage: storageMode(),
    passcode_required: isPasscodeRequired(),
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
