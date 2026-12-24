"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gesturesLibrary from "@/data/gestures.json";
import { FINGER_SPECS } from "@/lib/fingers";
import type { ActivityEvent, CatalogStats, DeviceHealth, Frame, GestureDef, TranslationAnalysis } from "@/lib/types";

export interface GestureItem {
  gesture_id: string;
  name_ar: string;
  name_en: string;
  handshape: string;
  linguistic_validation: string;
  mechanical_validation?: string;
  target_pose?: Record<string, number>;
}

export interface SequenceStepInput {
  gestureId?: string;
  label: string;
  pose: number[];
  move_ms: number;
  hold_ms: number;
}

export interface StatusPayload {
  online: boolean;
  last_seen_ms: number | null;
  storage: string;
  passcode_required: boolean;
  llm_configured?: boolean;
  llm_provider?: string | null;
  catalog_stats?: CatalogStats;
  health: DeviceHealth | null;
  queue_length: number;
  events: ActivityEvent[];
  actuators: { key: string; description: string }[];
  gestures: GestureItem[];
}

const GESTURES_BY_ID = new Map<string, GestureDef>(
  (gesturesLibrary.gestures as unknown as GestureDef[]).map((g) => [g.gesture_id, g])
);
const ACTUATOR_KEYS = gesturesLibrary.actuators.map((a) => a.key);
const REST_POSE: number[] = [0, 0, 0, 0, 0];

function poseObjectToArray(pose: Record<string, number>): number[] {
  return ACTUATOR_KEYS.map((k) => pose[k] ?? 0);
}

function sanitizeMoveMs(requested: number, targetPose: number[]): number {
  const maxPct = targetPose.reduce((mx, v) => Math.max(mx, Math.abs(v)), 0);
  const speedMin = Math.max(500, Math.ceil((maxPct * 500) / 100));
  const raw = Number.isFinite(requested) ? Math.round(requested) : 700;
  return Math.max(speedMin, Math.min(5000, raw));
}

function sanitizeHoldMs(requested: number): number {
  const raw = Number.isFinite(requested) ? Math.round(requested) : 1200;
  return Math.max(0, Math.min(5000, raw));
}

export function useHandConsole() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [passcode, setPasscode] = useState("");
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Manual sliders + 3D preview state
  const [sliderPose, setSliderPose] = useState<number[]>(REST_POSE);
  const [previewPose, setPreviewPose] = useState<number[]>(REST_POSE);
  const [moveMs, setMoveMs] = useState(700);
  const [holdMs, setHoldMs] = useState(1200);

  // Active sign readout for the Sign Meaning Display Box
  const [activeGestureId, setActiveGestureId] = useState<string>("OPEN_HAND");
  const [currentSignMeaning, setCurrentSignMeaning] = useState<string>("Open Hand / Ready");
  const [currentGloss, setCurrentGloss] = useState<string>("OPEN_HAND · 5-Handshape (All digits extended)");
  const [confidence, setConfidence] = useState<number | null>(1.0);
  const [methodLabel, setMethodLabel] = useState<string>("STANDBY");
  const [feedback, setFeedback] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [translation, setTranslation] = useState<TranslationAnalysis | null>(null);
  const [translating, setTranslating] = useState(false);

  const animTimersRef = useRef<number[]>([]);
  const lastCamSyncAtRef = useRef<number>(0);
  const lastCamPoseRef = useRef<number[]>(REST_POSE);
  const camSyncInFlightRef = useRef<boolean>(false);

  const clearAnimTimers = useCallback(() => {
    for (const t of animTimersRef.current) window.clearTimeout(t);
    animTimersRef.current = [];
  }, []);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? (localStorage.getItem("bionic_passcode") ?? "") : "";
    if (saved) setPasscode(saved);
    return () => clearAnimTimers();
  }, [clearAnimTimers]);

  const headers = useMemo(() => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (passcode) h["X-Control-Passcode"] = passcode;
    return h;
  }, [passcode]);

  const refresh = useCallback(async () => {
    const t0 = performance.now();
    try {
      const res = await fetch("/api/v1/status", {
        headers: passcode ? { "X-Control-Passcode": passcode } : {},
        cache: "no-store",
      });
      const elapsed = Math.max(1, Math.round(performance.now() - t0));
      if (res.status === 401) {
        setNeedsPasscode(true);
        return;
      }
      if (res.status === 503) {
        // Server refuses control until CONTROL_PASSCODE is configured; say so instead of failing silently.
        const err = (await res.json().catch(() => null)) as { message?: string } | null;
        setFeedback(err?.message ?? "Server is not configured for remote control.");
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as StatusPayload;
      setNeedsPasscode(false);
      setStatus(data);
      setLatencyMs(elapsed);
    } catch {
      // Keep last known status across transient polls
    }
  }, [passcode]);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 1000);
    return () => window.clearInterval(id);
  }, [refresh]);

  // Animate a multi-keyframe gesture sequence in the 3D viewport (non-blocking preview)
  const playPreviewSequence = useCallback(
    (items: { gestureId: string; meaning: string; gloss: string; confidence: number | null; method: string; frames?: Frame[] }[]) => {
      clearAnimTimers();
      let offset = 0;

      for (const item of items) {
        const g = GESTURES_BY_ID.get(item.gestureId);
        const resolvedFrames: Frame[] =
          item.frames && item.frames.length > 0
            ? item.frames
            : g
              ? g.keyframes.map((kf) => ({
                  p: poseObjectToArray(kf.pose),
                  move_ms: kf.move_ms,
                  hold_ms: kf.hold_ms,
                }))
              : [];
        if (resolvedFrames.length === 0) continue;

        const tStart = window.setTimeout(() => {
          setActiveGestureId(item.gestureId);
          setCurrentSignMeaning(item.meaning);
          setCurrentGloss(item.gloss);
          setConfidence(item.confidence);
          setMethodLabel(item.method);
        }, offset);
        animTimersRef.current.push(tStart);

        for (const kf of resolvedFrames) {
          const targetArr = kf.p;
          const tFrame = window.setTimeout(() => {
            setPreviewPose(targetArr);
            setSliderPose(targetArr);
          }, offset);
          animTimersRef.current.push(tFrame);
          offset += kf.move_ms + kf.hold_ms;
        }

        // Return to rest after gesture completes
        const tRest = window.setTimeout(() => {
          setPreviewPose(REST_POSE);
        }, offset);
        animTimersRef.current.push(tRest);
        offset += 800;
      }
    },
    [clearAnimTimers]
  );

  const sendMessage = useCallback(
    async (inputText: string) => {
      const trimmed = inputText.trim();
      if (!trimmed) return;
      setBusy(true);
      setFeedback("Interpreting message...");
      try {
        const res = await fetch("/api/v1/messages", {
          method: "POST",
          headers,
          body: JSON.stringify({ text: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFeedback(`Error: ${data.error ?? res.statusText}`);
          return;
        }

        const interp = data.interpretation;
        const signs = (interp?.signs ?? []) as {
          intent_id: string;
          intent_label_ar: string;
          gesture_id: string | null;
          reason_ar: string | null;
          frames?: Frame[];
        }[];
        const performable = signs.filter((s) => Boolean(s.gesture_id));

        if (performable.length > 0) {
          const seq = performable.map((s) => {
            const g = GESTURES_BY_ID.get(s.gesture_id!);
            const customFrame = s.gesture_id === "CUSTOM_POSE" ? s.frames?.[0] : undefined;
            return {
              gestureId: s.gesture_id!,
              meaning: `${s.intent_label_ar}${g ? ` — ${g.name_en}` : ""}`,
              gloss: customFrame
                ? `CUSTOM_POSE · T:${customFrame.p[0]}% I:${customFrame.p[1]}% M:${customFrame.p[2]}% R:${customFrame.p[3]}% L:${customFrame.p[4]}%`
                : `${s.gesture_id} · ${g?.handshape ?? "Supabase dynamic sequence"}`,
              confidence: typeof interp?.confidence === "number" ? interp.confidence : 1.0,
              method: (interp?.method ?? "rules").toUpperCase(),
              frames: s.frames,
            };
          });
          playPreviewSequence(seq);
        } else {
          setActiveGestureId("UNSUPPORTED");
          setCurrentSignMeaning(interp?.reason_ar ?? "Unsupported / Not Executed");
          setCurrentGloss(`NO MOTION · ${interp?.reason ?? "unmatched"}`);
          setConfidence(typeof interp?.confidence === "number" ? interp.confidence : 0);
          setMethodLabel((interp?.method ?? "rules").toUpperCase());
        }

        if (data.execution?.ok) {
          const summary = signs
            .map((s) => (s.gesture_id ? `${s.intent_label_ar} (${s.gesture_id})` : `${s.intent_label_ar} [skipped]`))
            .join(" → ");
          setFeedback(`Queued on hardware: ${summary}`);
        } else {
          setFeedback(
            data.execution?.detail ||
              interp?.reason_ar ||
              `3D Preview active · Hardware status: ${data.execution?.status ?? "offline"}`
          );
        }
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [headers, playPreviewSequence, refresh]
  );

  const translateSentence = useCallback(
    async (inputText: string) => {
      const trimmed = inputText.trim();
      if (!trimmed) return;
      setTranslating(true);
      setFeedback("Translating sentence against right-hand vocabulary...");
      try {
        const res = await fetch("/api/v1/translate", {
          method: "POST",
          headers,
          body: JSON.stringify({ text: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFeedback(`Error: ${data.error ?? res.statusText}`);
          return;
        }
        const analysis = data.translation as TranslationAnalysis | undefined;
        if (!analysis) {
          setFeedback("Translation response empty.");
          return;
        }
        setTranslation(analysis);
        setMethodLabel(analysis.method === "llm" ? "TRANSLATE • LLM" : "TRANSLATE • RULES");
        setConfidence(
          analysis.overall_status === "translatable"
            ? 1.0
            : analysis.overall_status === "partial"
              ? 0.65
              : 0
        );

        if (analysis.sequence_gesture_ids.length > 0) {
          const firstId = analysis.sequence_gesture_ids[0];
          const firstG = GESTURES_BY_ID.get(firstId);
          const firstSegFrames = analysis.segments.find((s) => (s.gesture_id ?? s.alternative_gesture_id) === firstId)?.frames;
          setActiveGestureId(firstId);
          setCurrentSignMeaning(analysis.summary_ar);
          setCurrentGloss(
            `TRANSLATE · [${analysis.sequence_gesture_ids.join(" → ")}]${
              analysis.missing_vocabulary.length > 0
                ? ` · Missing: ${analysis.missing_vocabulary.join(", ")}`
                : ""
            }`
          );
          if (firstSegFrames && firstSegFrames.length > 0) {
            const poseArr = firstSegFrames[0].p;
            setPreviewPose(poseArr);
            setSliderPose(poseArr);
          } else if (firstG?.keyframes[0]) {
            const poseArr = poseObjectToArray(firstG.keyframes[0].pose);
            setPreviewPose(poseArr);
            setSliderPose(poseArr);
          }
          setFeedback(`Mapped ${analysis.sequence_gesture_ids.length} right-hand sign(s). Review below or Actuate Sequence.`);
        } else {
          setActiveGestureId("UNSUPPORTED");
          setCurrentSignMeaning(analysis.summary_ar);
          setCurrentGloss(
            analysis.hardware_blockers[0] ??
              (analysis.missing_vocabulary.length > 0
                ? `Missing vocab: ${analysis.missing_vocabulary.join(", ")}`
                : "UNTRANSLATABLE WITH SINGLE RIGHT HAND")
          );
          setFeedback(analysis.summary_ar);
        }
      } catch {
        setFeedback("Network error while translating sentence.");
      } finally {
        setTranslating(false);
      }
    },
    [headers]
  );

  const runGesture = useCallback(
    async (gestureId: string) => {
      const g = GESTURES_BY_ID.get(gestureId);
      if (g) {
        playPreviewSequence([
          {
            gestureId,
            meaning: `${g.name_ar} — ${g.name_en}`,
            gloss: `${gestureId} · ${g.handshape}`,
            confidence: 1.0,
            method: "PRESET",
          },
        ]);
      }
      setBusy(true);
      setFeedback(`Triggering ${gestureId}...`);
      try {
        const res = await fetch(`/api/v1/gestures/${encodeURIComponent(gestureId)}/execute`, {
          method: "POST",
          headers,
        });
        const data = await res.json();
        setFeedback(
          data.execution?.ok
            ? `Queued ${gestureId} on ESP32`
            : `3D Preview active · Hardware: ${data.execution?.detail || data.error || data.execution?.status || "offline"}`
        );
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [headers, playPreviewSequence, refresh]
  );

  const updateSliderLocal = useCallback(
    (nextPose: number[]) => {
      clearAnimTimers();
      setSliderPose(nextPose);
      setPreviewPose(nextPose);
      setActiveGestureId("CUSTOM_POSE");
      setCurrentSignMeaning("Manual Joint Override");
      setCurrentGloss(
        `T:${nextPose[0]}% I:${nextPose[1]}% M:${nextPose[2]}% R:${nextPose[3]}% L:${nextPose[4]}%`
      );
      setConfidence(null);
      setMethodLabel("MANUAL");
    },
    [clearAnimTimers]
  );

  const sendPose = useCallback(
    async (overridePose?: number[]) => {
      const target = (overridePose ?? sliderPose).slice(0, 5).map((v) => Math.max(0, Math.min(100, Math.round(v))));
      while (target.length < 5) target.push(0);
      const effectiveMoveMs = sanitizeMoveMs(moveMs, target);
      const effectiveHoldMs = sanitizeHoldMs(holdMs);

      updateSliderLocal(target);
      const tReturn = window.setTimeout(() => {
        setPreviewPose(REST_POSE);
      }, effectiveMoveMs + effectiveHoldMs);
      animTimersRef.current.push(tReturn);

      setBusy(true);
      setFeedback(`Sending pose [${target.join(", ")}] to ESP32...`);
      try {
        const res = await fetch("/api/v1/pose", {
          method: "POST",
          headers,
          body: JSON.stringify({ p: target, move_ms: effectiveMoveMs, hold_ms: effectiveHoldMs }),
        });
        const data = await res.json().catch(() => ({}));
        setFeedback(
          res.ok && data.execution?.ok
            ? `Queued pose [${target.join(", ")}]% on ESP32`
            : `3D Preview active · Hardware: ${data.execution?.detail || data.error || res.statusText || "offline"}`
        );
        refresh();
      } catch {
        setFeedback(`3D Preview active · Network unreachable`);
      } finally {
        setBusy(false);
      }
    },
    [headers, holdMs, moveMs, refresh, sliderPose, updateSliderLocal]
  );

  const sendSequence = useCallback(
    async (steps: SequenceStepInput[], sequenceName = "RIGHT_HAND_SEQ") => {
      if (steps.length === 0) return;
      clearAnimTimers();
      let offset = 0;

      for (const s of steps) {
        const poseArr = s.pose.map((v) => Math.max(0, Math.min(100, Math.round(v))));
        const tStep = window.setTimeout(() => {
          setActiveGestureId(s.gestureId || "SEQUENCE");
          setCurrentSignMeaning(s.label);
          setCurrentGloss(
            `SEQ STEP · T:${poseArr[0]}% I:${poseArr[1]}% M:${poseArr[2]}% R:${poseArr[3]}% L:${poseArr[4]}%`
          );
          setConfidence(1.0);
          setMethodLabel("SEQUENCE");
          setPreviewPose(poseArr);
          setSliderPose(poseArr);
        }, offset);
        animTimersRef.current.push(tStep);
        offset += s.move_ms + s.hold_ms;
      }

      const tRest = window.setTimeout(() => {
        setPreviewPose(REST_POSE);
      }, offset);
      animTimersRef.current.push(tRest);

      setBusy(true);
      setFeedback(`Executing right-hand sequence (${steps.length} steps)...`);
      try {
        const frames = steps.map((s) => ({
          p: s.pose.map((v) => Math.max(0, Math.min(100, Math.round(v)))),
          move_ms: s.move_ms,
          hold_ms: s.hold_ms,
        }));
        const res = await fetch("/api/v1/pose", {
          method: "POST",
          headers,
          body: JSON.stringify({ frames, label: sequenceName }),
        });
        const data = await res.json();
        setFeedback(
          data.execution?.ok
            ? `Queued ${steps.length}-step sequence on ESP32`
            : `3D Preview sequence active · Hardware: ${data.execution?.detail || data.error || "offline"}`
        );
        refresh();
      } catch {
        setFeedback("3D Preview sequence active · Network unreachable");
      } finally {
        setBusy(false);
      }
    },
    [clearAnimTimers, headers, refresh]
  );

  const applyCameraPose = useCallback(
    async (
      pose: number[],
      detected?: { gestureId: string; nameAr: string; nameEn: string; handshape: string; confidence: number } | null,
      syncToHardware = false,
      forceSend = false
    ): Promise<{ ok: boolean; status?: string; detail?: string }> => {
      const clamped = pose.slice(0, 5).map((v) => Math.max(0, Math.min(100, Math.round(v))));
      while (clamped.length < 5) clamped.push(0);

      clearAnimTimers();
      setPreviewPose(clamped);
      setSliderPose(clamped);

      if (detected) {
        setActiveGestureId(detected.gestureId);
        setCurrentSignMeaning(`${detected.nameAr} — ${detected.nameEn}`);
        setCurrentGloss(`CAMERA CAPTURE · ${detected.handshape}`);
        setConfidence(detected.confidence);
        setMethodLabel("CAMERA AI");
      } else {
        setActiveGestureId("CAMERA_CAPTURE");
        setCurrentSignMeaning("Captured Right-Hand Pose");
        setCurrentGloss(`STEADY CAPTURE · T:${clamped[0]}% I:${clamped[1]}% M:${clamped[2]}% R:${clamped[3]}% L:${clamped[4]}%`);
        setConfidence(null);
        setMethodLabel("CAMERA");
      }

      if (!syncToHardware) return { ok: false, status: "preview_only" };
      if (camSyncInFlightRef.current) return { ok: false, status: "busy", detail: "Previous camera dispatch in progress." };
      const now = Date.now();
      const maxDelta = clamped.reduce((mx, v, idx) => Math.max(mx, Math.abs(v - (lastCamPoseRef.current[idx] ?? 0))), 0);
      if (!forceSend && (now - lastCamSyncAtRef.current < 800 || maxDelta < 20)) {
        return { ok: false, status: "throttled" };
      }

      const camMoveMs = sanitizeMoveMs(600, clamped);
      const camHoldMs = 1000;
      const tReturn = window.setTimeout(() => {
        setPreviewPose(REST_POSE);
      }, camMoveMs + camHoldMs);
      animTimersRef.current.push(tReturn);

      lastCamSyncAtRef.current = now;
      lastCamPoseRef.current = clamped;
      camSyncInFlightRef.current = true;
      try {
        const res = await fetch("/api/v1/pose", {
          method: "POST",
          headers,
          body: JSON.stringify({ p: clamped, move_ms: camMoveMs, hold_ms: camHoldMs }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.execution?.ok) {
          setFeedback(
            detected
              ? `Camera queued ${detected.gestureId} [${clamped.join(", ")}]% on ESP32`
              : `Camera queued [${clamped.join(", ")}]% on ESP32`
          );
          refresh();
          return { ok: true, status: "queued" };
        }
        const detail = data?.execution?.detail || data?.error || res.statusText || "Hardware unavailable";
        setFeedback(`Camera 3D preview · Hardware: ${detail}`);
        refresh();
        return { ok: false, status: data?.execution?.status ?? "failed", detail };
      } catch {
        setFeedback("Camera 3D preview · Network unreachable");
        return { ok: false, status: "network_error", detail: "Network unreachable" };
      } finally {
        camSyncInFlightRef.current = false;
      }
    },
    [clearAnimTimers, headers, refresh]
  );

  const testSingleFinger = useCallback(
    async (
      fingerIndex: number,
      percent: number,
      options?: { isolate?: boolean; autoReturn?: boolean; moveMsOverride?: number; holdMsOverride?: number }
    ) => {
      const finger = FINGER_SPECS[fingerIndex];
      if (!finger) return;
      const clampedPct = Math.max(0, Math.min(100, Math.round(percent)));
      const isolate = options?.isolate ?? true;
      const autoReturn = options?.autoReturn ?? false;

      const target = isolate ? [...REST_POSE] : sliderPose.map((v) => Math.max(0, Math.min(100, Math.round(v))));
      target[fingerIndex] = clampedPct;

      const effectiveMoveMs = sanitizeMoveMs(options?.moveMsOverride ?? moveMs, target);
      const effectiveHoldMs = sanitizeHoldMs(options?.holdMsOverride ?? holdMs);

      clearAnimTimers();
      setSliderPose(target);
      setPreviewPose(target);
      setActiveGestureId(`TEST_${finger.key.toUpperCase()}`);
      setCurrentSignMeaning(`${finger.name} (${finger.nameAr}) — ${clampedPct}%`);
      setCurrentGloss(
        `${finger.channel} · ${clampedPct}% flex${isolate ? " · Isolated" : " · Combined"}`
      );
      setConfidence(null);
      setMethodLabel("FINGER TEST");

      if (autoReturn) {
        const tReturn = window.setTimeout(() => {
          const returned = isolate ? [...REST_POSE] : target.map((v, idx) => (idx === fingerIndex ? 0 : v));
          setPreviewPose(returned);
          setSliderPose(returned);
        }, effectiveMoveMs + effectiveHoldMs);
        animTimersRef.current.push(tReturn);
      }

      setBusy(true);
      setFeedback(`Sending ${finger.name} (${finger.channel}) -> ${clampedPct}% to ESP32...`);
      try {
        const res = await fetch("/api/v1/pose", {
          method: "POST",
          headers,
          body: JSON.stringify({ p: target, move_ms: effectiveMoveMs, hold_ms: effectiveHoldMs }),
        });
        const data = await res.json().catch(() => ({}));
        setFeedback(
          res.ok && data.execution?.ok
            ? `Queued ${finger.name} (${finger.channel}) -> ${clampedPct}% on ESP32`
            : `3D Preview (${finger.name} ${clampedPct}%) · Hardware: ${data.execution?.detail || data.error || "offline"}`
        );
        refresh();
      } catch {
        setFeedback(`3D Preview (${finger.name} ${clampedPct}%) · Network unreachable`);
      } finally {
        setBusy(false);
      }
    },
    [clearAnimTimers, headers, holdMs, moveMs, refresh, sliderPose]
  );

  const emergencyStop = useCallback(async () => {
    clearAnimTimers();
    setMethodLabel("ESTOP");
    setFeedback("Sending EMERGENCY STOP...");
    await fetch("/api/v1/stop", { method: "POST", headers });
    refresh();
  }, [clearAnimTimers, headers, refresh]);

  const resetDevice = useCallback(async () => {
    clearAnimTimers();
    setSliderPose(REST_POSE);
    setPreviewPose(REST_POSE);
    setActiveGestureId("OPEN_HAND");
    setCurrentSignMeaning("Open Hand / Rest");
    setCurrentGloss("OPEN_HAND · 0% extended (Rest)");
    setConfidence(1.0);
    setMethodLabel("RESET");
    setFeedback("Resetting pose & clearing e-stop...");
    await fetch("/api/v1/reset", { method: "POST", headers });
    refresh();
  }, [clearAnimTimers, headers, refresh]);

  const unlockWithPasscode = useCallback(
    (code: string) => {
      setPasscode(code);
      if (typeof window !== "undefined") localStorage.setItem("bionic_passcode", code);
    },
    []
  );

  // Use live ESP32 hardware pose whenever ESP32 is online and actively executing
  const health = status?.health ?? null;
  const activePose = useMemo(() => {
    if (status?.online && health?.state === "executing" && Array.isArray(health.pose) && health.pose.length === 5) {
      return health.pose;
    }
    return previewPose;
  }, [health, previewPose, status?.online]);

  return {
    status,
    health,
    latencyMs,
    passcode,
    needsPasscode,
    unlockWithPasscode,
    activePose,
    sliderPose,
    moveMs,
    holdMs,
    setMoveMs,
    setHoldMs,
    activeGestureId,
    currentSignMeaning,
    currentGloss,
    confidence,
    methodLabel,
    feedback,
    busy,
    translation,
    translating,
    sendMessage,
    translateSentence,
    runGesture,
    updateSliderLocal,
    sendPose,
    sendSequence,
    applyCameraPose,
    testSingleFinger,
    emergencyStop,
    resetDevice,
  };
}
