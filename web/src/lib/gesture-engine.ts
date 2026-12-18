import { createHash } from "node:crypto";
import rawLibrary from "@/data/gestures.json";
import type { DeviceCommand, Frame, GestureDef, GestureLibraryFile, IntentDef } from "./types";

export const MOTION_LIMITS = {
  actuatorCount: 5,
  maxFrames: 12,
  minMoveMs: 150,
  maxMoveMs: 5000,
  maxHoldMs: 5000,
  maxTotalMs: 20000,
  minMsPerFullTravel: 500,
  returnToRestMs: 800,
} as const;

export const library = rawLibrary as unknown as GestureLibraryFile;
export const actuatorKeys = library.actuators.map((a) => a.key);
export const restList = actuatorKeys.map((k) => library.rest_pose[k] ?? 0);

const gesturesById = new Map<string, GestureDef>(library.gestures.map((g) => [g.gesture_id, g]));
const intentsById = new Map<string, IntentDef>(library.intents.map((i) => [i.intent_id, i]));

export function getGesture(gestureId: string): GestureDef | undefined {
  return gesturesById.get(gestureId);
}

export function getIntent(intentId: string): IntentDef | undefined {
  return intentsById.get(intentId);
}

export function validateFrames(frames: Frame[], startPose: number[] = restList): string | null {
  if (frames.length < 1 || frames.length > MOTION_LIMITS.maxFrames) {
    return `frame count ${frames.length} not in 1..${MOTION_LIMITS.maxFrames}`;
  }
  let total = 0;
  let prev = [...startPose];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f.p.length !== MOTION_LIMITS.actuatorCount) {
      return `frame ${i}: expected ${MOTION_LIMITS.actuatorCount} positions, got ${f.p.length}`;
    }
    let travel = 0;
    for (let a = 0; a < f.p.length; a++) {
      const v = f.p[a];
      if (!Number.isInteger(v) || v < 0 || v > 100) {
        return `frame ${i}: actuator ${a} position ${v} not in 0..100`;
      }
      travel = Math.max(travel, Math.abs(v - prev[a]));
    }
    if (!Number.isInteger(f.move_ms) || f.move_ms < MOTION_LIMITS.minMoveMs || f.move_ms > MOTION_LIMITS.maxMoveMs) {
      return `frame ${i}: move_ms ${f.move_ms} not in ${MOTION_LIMITS.minMoveMs}..${MOTION_LIMITS.maxMoveMs}`;
    }
    if (!Number.isInteger(f.hold_ms) || f.hold_ms < 0 || f.hold_ms > MOTION_LIMITS.maxHoldMs) {
      return `frame ${i}: hold_ms ${f.hold_ms} not in 0..${MOTION_LIMITS.maxHoldMs}`;
    }
    if (travel * MOTION_LIMITS.minMsPerFullTravel > f.move_ms * 100) {
      return `frame ${i}: moving ${travel}% in ${f.move_ms} ms exceeds speed limit (100% needs >= ${MOTION_LIMITS.minMsPerFullTravel} ms)`;
    }
    total += f.move_ms + f.hold_ms;
    prev = f.p;
  }
  if (total > MOTION_LIMITS.maxTotalMs) {
    return `total duration ${total} ms exceeds ${MOTION_LIMITS.maxTotalMs} ms`;
  }
  return null;
}

export function commandIdFor(requestId: string, tag: string): string {
  return createHash("sha256").update(`${requestId}|${tag}`).digest("hex").slice(0, 32);
}

export function buildGestureCommand(gestureId: string, requestId: string): { command?: DeviceCommand; error?: string } {
  const gesture = getGesture(gestureId);
  if (!gesture) return { error: `unknown gesture ${gestureId}` };
  const frames: Frame[] = gesture.keyframes.map((kf) => ({
    p: actuatorKeys.map((k) => kf.pose[k] ?? 0),
    move_ms: kf.move_ms,
    hold_ms: kf.hold_ms,
  }));
  const err = validateFrames(frames, restList);
  if (err) return { error: err };
  return {
    command: {
      command_id: commandIdFor(requestId, gestureId),
      type: "execute_gesture",
      gesture_id: gestureId,
      frames,
      return_to_rest: true,
    },
  };
}

export function buildPoseCommand(
  pose: number[],
  moveMs: number,
  holdMs: number,
  requestId: string
): { command?: DeviceCommand; error?: string } {
  const frames: Frame[] = [{ p: pose, move_ms: moveMs, hold_ms: holdMs }];
  const err = validateFrames(frames, restList);
  if (err) return { error: err };
  return {
    command: {
      command_id: commandIdFor(requestId, `CUSTOM_${pose.join("_")}`),
      type: "execute_gesture",
      gesture_id: "CUSTOM_POSE",
      frames,
      return_to_rest: true,
    },
  };
}

export function buildSequenceCommand(
  frames: Frame[],
  label: string,
  requestId: string
): { command?: DeviceCommand; error?: string } {
  const err = validateFrames(frames, restList);
  if (err) return { error: err };
  const cleanLabel = (label || "CUSTOM_SEQ")
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_")
    .slice(0, 31) || "CUSTOM_SEQ";
  return {
    command: {
      command_id: commandIdFor(requestId, `${cleanLabel}_${frames.length}`),
      type: "execute_gesture",
      gesture_id: cleanLabel,
      frames,
      return_to_rest: true,
    },
  };
}
