import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireControlPasscode } from "@/lib/auth";
import { dispatchCommands } from "@/lib/dispatch";
import { buildGestureCommand } from "@/lib/gesture-engine";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  const { id } = await context.params;
  const gestureId = id.toUpperCase();
  const requestId = `web-${randomUUID()}`;
  const built = buildGestureCommand(gestureId, requestId);

  if (built.error || !built.command) {
    return NextResponse.json({ error: built.error ?? "unknown gesture" }, { status: 404 });
  }

  const execution = await dispatchCommands([built.command], `Gesture ${gestureId}`);
  return NextResponse.json({ request_id: requestId, gesture_id: gestureId, execution });
}
