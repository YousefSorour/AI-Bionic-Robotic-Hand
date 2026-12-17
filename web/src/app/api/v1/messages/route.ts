import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { interpretMessage } from "@/lib/ai-agent";
import { requireControlPasscode } from "@/lib/auth";
import { BackendError, interpretViaBackend } from "@/lib/backend-client";
import { dispatchCommands } from "@/lib/dispatch";
import { buildGestureCommand } from "@/lib/gesture-engine";
import { appendEvent } from "@/lib/store";
import type { DeviceCommand, Interpretation } from "@/lib/types";

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  let body: { text?: string; request_id?: string };
  try {
    body = (await req.json()) as { text?: string; request_id?: string };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const text = (body.text ?? "").trim();
  if (!text || text.length > 500) {
    return NextResponse.json({ error: "text must be 1..500 characters" }, { status: 422 });
  }

  const requestId = (body.request_id ?? `web-${randomUUID()}`).slice(0, 100);

  // Use FastAPI shared AI when BACKEND_URL is configured; otherwise fall back to built-in rules/LLM.
  let interpretation: Interpretation;
  if ((process.env.BACKEND_URL ?? "").trim()) {
    try {
      interpretation = await interpretViaBackend(text);
    } catch (err) {
      const code = err instanceof BackendError ? err.code : "backend_bad_response";
      const message = err instanceof Error ? err.message : "AI backend error";
      await appendEvent("error", `Text "${text}" -> not executed (${code})`);
      return NextResponse.json({ error: message, code }, { status: code === "backend_not_configured" ? 503 : 502 });
    }
  } else {
    interpretation = await interpretMessage(text);
  }
  const performable = interpretation.signs.map((s) => s.gesture_id).filter((g): g is string => Boolean(g));

  if (interpretation.status !== "success" || performable.length === 0) {
    await appendEvent("message", `Text "${text}" -> not executed (${interpretation.reason ?? "unsupported"})`);
    return NextResponse.json({
      request_id: requestId,
      interpretation,
      execution: { ok: false, status: "not_executed", command_ids: [], detail: interpretation.reason_ar },
    });
  }

  const commands: DeviceCommand[] = [];
  for (let i = 0; i < performable.length; i++) {
    const stepId = performable.length === 1 ? requestId : `${requestId}.${i}`;
    const built = buildGestureCommand(performable[i], stepId);
    if (built.error || !built.command) {
      return NextResponse.json(
        {
          request_id: requestId,
          interpretation,
          execution: { ok: false, status: "rejected", command_ids: [], detail: built.error },
        },
        { status: 400 }
      );
    }
    commands.push(built.command);
  }

  const execution = await dispatchCommands(commands, `Text "${text}" -> [${performable.join(" → ")}]`);
  return NextResponse.json({ request_id: requestId, interpretation, execution });
}
