import { formatDeviceError } from "./device-error";
import { getGesture } from "./gesture-engine";
import { appendEvent, enqueueCommands, getHealth, getQueue } from "./store";
import type { DeviceCommand } from "./types";

const OFFLINE_THRESHOLD_MS = 15000;

export interface DispatchOutcome {
  ok: boolean;
  status:
    | "queued"
    | "blocked"
    | "busy"
    | "device_offline"
    | "estop_active"
    | "not_calibrated"
    | "failed"
    | "rejected";
  command_ids: string[];
  detail?: string;
}

export async function dispatchCommands(commands: DeviceCommand[], label: string): Promise<DispatchOutcome> {
  const requireValidated = process.env.REQUIRE_VALIDATED_GESTURES === "true";
  for (const cmd of commands) {
    if (cmd.gesture_id !== "CUSTOM_POSE") {
      const g = getGesture(cmd.gesture_id);
      if (requireValidated && g && g.linguistic_validation.status !== "verified") {
        return { ok: false, status: "blocked", command_ids: [], detail: "gesture not linguistically verified" };
      }
    }
  }

  const health = await getHealth();
  if (!health || Date.now() - health.updated_at_ms > OFFLINE_THRESHOLD_MS) {
    return {
      ok: false,
      status: "device_offline",
      command_ids: [],
      detail: "ESP32 has not synced recently. Ensure it is powered, on Wi-Fi, and configured with this Vercel URL.",
    };
  }
  if (health.state === "estop") {
    return { ok: false, status: "estop_active", command_ids: [], detail: "Emergency stop latched; click Reset first." };
  }
  const queue = await getQueue();
  if (queue.length >= 4 || queue.length + commands.length > 8) {
    return {
      ok: false,
      status: "busy",
      command_ids: [],
      detail: "Command queue full; wait a moment for ESP32 or click E-Stop.",
    };
  }
  if (!health.calibrated) {
    return {
      ok: false,
      status: "not_calibrated",
      command_ids: [],
      detail: "HAND_CALIBRATED=0 on ESP32. Calibrate the 5 servos via serial (`cal`) first.",
    };
  }
  if (health.state === "error") {
    return {
      ok: false,
      status: "failed",
      command_ids: [],
      detail: formatDeviceError(health.last_error),
    };
  }

  await enqueueCommands(commands);
  await appendEvent("command", label);
  return {
    ok: true,
    status: "queued",
    command_ids: commands.map((c) => c.command_id),
  };
}
