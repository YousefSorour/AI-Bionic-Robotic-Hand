import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireControlPasscode } from "@/lib/auth";
import { dispatchCommands } from "@/lib/dispatch";
import { buildPoseCommand, buildSequenceCommand } from "@/lib/gesture-engine";
import type { Frame } from "@/lib/types";

function isValidPose(v: unknown): v is number[] {
  return Array.isArray(v) && v.length === 5 && v.every((n) => typeof n === "number" && Number.isInteger(n));
}

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  let body: { p?: unknown; move_ms?: unknown; hold_ms?: unknown; frames?: unknown; label?: unknown };
  try {
    body = (await req.json()) as { p?: unknown; move_ms?: unknown; hold_ms?: unknown; frames?: unknown; label?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const requestId = `pose-${randomUUID()}`;

  // Multi-frame right-hand sequence mode
  if (Array.isArray(body.frames)) {
    const parsedFrames: Frame[] = [];
    for (const raw of body.frames) {
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: "invalid frame entry" }, { status: 422 });
      }
      const f = raw as { p?: unknown; move_ms?: unknown; hold_ms?: unknown };
      if (!isValidPose(f.p)) {
        return NextResponse.json({ error: "each frame.p must be 5 integers (0..100)" }, { status: 422 });
      }
      const moveMs = typeof f.move_ms === "number" && Number.isInteger(f.move_ms) ? f.move_ms : 700;
      const holdMs = typeof f.hold_ms === "number" && Number.isInteger(f.hold_ms) ? f.hold_ms : 1200;
      parsedFrames.push({ p: f.p, move_ms: moveMs, hold_ms: holdMs });
    }
    const label = typeof body.label === "string" ? body.label : "CUSTOM_SEQ";
    const built = buildSequenceCommand(parsedFrames, label, requestId);
    if (built.error || !built.command) {
      return NextResponse.json({ error: built.error ?? "invalid sequence" }, { status: 400 });
    }
    const execution = await dispatchCommands([built.command], `Right-hand sequence (${parsedFrames.length} frames)`);
    return NextResponse.json({ request_id: requestId, execution });
  }

  // Single-pose mode
  if (!isValidPose(body.p)) {
    return NextResponse.json({ error: "p must be an array of 5 integers (0..100)" }, { status: 422 });
  }
  const moveMs = typeof body.move_ms === "number" && Number.isInteger(body.move_ms) ? body.move_ms : 800;
  const holdMs = typeof body.hold_ms === "number" && Number.isInteger(body.hold_ms) ? body.hold_ms : 2000;

  const built = buildPoseCommand(body.p, moveMs, holdMs, requestId);
  if (built.error || !built.command) {
    return NextResponse.json({ error: built.error ?? "invalid pose" }, { status: 400 });
  }

  const execution = await dispatchCommands([built.command], `Custom pose [${body.p.join(", ")}]`);
  return NextResponse.json({ request_id: requestId, execution });
}
