import { NextResponse } from "next/server";
import { requireDeviceToken } from "@/lib/auth";
import {
  appendEvent,
  clearQueue,
  consumeReset,
  consumeStop,
  popNextCommand,
  saveCommandStatus,
  saveHealth,
} from "@/lib/store";
import type { CommandStatus, DeviceHealth } from "@/lib/types";

interface SyncBody extends DeviceHealth {
  recent_commands?: CommandStatus[];
}

export async function POST(req: Request) {
  const authErr = requireDeviceToken(req);
  if (authErr) return authErr;

  let body: SyncBody;
  try {
    body = (await req.json()) as SyncBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  await saveHealth({
    device: body.device ?? "bionic-hand",
    firmware: body.firmware ?? "unknown",
    protocol: Number(body.protocol ?? 1),
    state: body.state ?? "idle",
    uptime_ms: Number(body.uptime_ms ?? 0),
    actuators: Number(body.actuators ?? 5),
    current_command_id: body.current_command_id ?? null,
    wifi_rssi: body.wifi_rssi ?? null,
    calibrated: Boolean(body.calibrated),
    driver_ok: body.driver_ok,
    energized: body.energized,
    cloud_configured: body.cloud_configured,
    pose: Array.isArray(body.pose) ? body.pose : undefined,
    last_error: body.last_error,
    updated_at_ms: Date.now(),
  });

  if (Array.isArray(body.recent_commands)) {
    for (const item of body.recent_commands) {
      if (item && typeof item.command_id === "string" && typeof item.status === "string") {
        await saveCommandStatus({
          command_id: item.command_id,
          status: item.status,
          error: item.error ?? null,
        });
        if (item.status === "aborted" || item.status === "failed") {
          await clearQueue();
        }
      }
    }
  }

  if (await consumeStop()) {
    await appendEvent("stop", "Emergency stop delivered to ESP32");
    return NextResponse.json({ stop: true, reset: false, command: null });
  }

  if (await consumeReset()) {
    await appendEvent("reset", "Reset delivered to ESP32");
    return NextResponse.json({ stop: false, reset: true, command: null });
  }

  const command = body.state === "idle" && !body.current_command_id ? await popNextCommand() : null;
  return NextResponse.json({ stop: false, reset: false, command });
}
