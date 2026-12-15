import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireControlPasscode } from "@/lib/auth";
import { dispatchCommands } from "@/lib/dispatch";
import { buildPoseCommand } from "@/lib/gesture-engine";

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  let body: { p?: unknown; move_ms?: unknown; hold_ms?: unknown };
  try {
    body = (await req.json()) as { p?: unknown; move_ms?: unknown; hold_ms?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  if (!Array.isArray(body.p) || body.p.length !== 5 || !body.p.every((v) => typeof v === "number" && Number.isInteger(v))) {
    return NextResponse.json({ error: "p must be an array of 5 integers (0..100)" }, { status: 422 });
  }
  const moveMs = typeof body.move_ms === "number" && Number.isInteger(body.move_ms) ? body.move_ms : 800;
  const holdMs = typeof body.hold_ms === "number" && Number.isInteger(body.hold_ms) ? body.hold_ms : 2000;

  const requestId = `pose-${randomUUID()}`;
  const built = buildPoseCommand(body.p as number[], moveMs, holdMs, requestId);
  if (built.error || !built.command) {
    return NextResponse.json({ error: built.error ?? "invalid pose" }, { status: 400 });
  }

  const execution = await dispatchCommands([built.command], `Custom pose [${(body.p as number[]).join(", ")}]`);
  return NextResponse.json({ request_id: requestId, execution });
}
