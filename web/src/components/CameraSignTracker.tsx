"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Clock, FlipHorizontal2, Radio, Sliders, Sparkles } from "lucide-react";
import { FINGER_SPECS } from "@/lib/fingers";
import type { GestureItem } from "@/hooks/useHandConsole";

interface Landmark {
  x: number;
  y: number;
  z?: number;
}

interface GestureCategory {
  categoryName?: string;
  score?: number;
}

interface GestureRecognizerOutput {
  landmarks?: Landmark[][];
  worldLandmarks?: Landmark[][];
  handednesses?: { categoryName?: string }[][];
  gestures?: GestureCategory[][];
}

interface DetectedMatch {
  gestureId: string;
  nameAr: string;
  nameEn: string;
  handshape: string;
  confidence: number;
}

interface CameraSignTrackerProps {
  gestures: GestureItem[];
  online: boolean;
  feedback?: string;
  onCameraPose: (
    pose: number[],
    detected: DetectedMatch | null,
    syncToHardware: boolean,
    forceSend?: boolean
  ) => Promise<{ ok: boolean; status?: string; detail?: string }>;
}

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MEDIAPIPE_GESTURE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const HOLD_OPTIONS_SEC = [1.0, 1.5, 2.0] as const;
const MAX_HAND_JITTER = 0.036;

function dist3(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angle3Deg(a: Landmark, b: Landmark, c: Landmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = (a.z ?? 0) - (b.z ?? 0);
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = (c.z ?? 0) - (b.z ?? 0);
  const m1 = Math.hypot(v1x, v1y, v1z);
  const m2 = Math.hypot(v2x, v2y, v2z);
  if (m1 < 1e-6 || m2 < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y + v1z * v2z) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** Quantize continuous tracking flexion to strict hardware-executable discrete states. */
function quantizeFlexion(pct: number, mode: "3state" | "binary"): number {
  if (mode === "binary") return pct >= 48 ? 100 : 0;
  if (pct < 30) return 0;
  if (pct < 70) return 50;
  return 100;
}

/**
 * Computes orientation-invariant flexion percentages [thumb, index, middle, ring, little]
 * using MediaPipe's 3D worldLandmarks plus neural gesture reinforcement for thumb accuracy.
 */
function computeRightHandFlexion3D(
  lm2d: Landmark[],
  worldLm: Landmark[] | undefined,
  topNeuralGesture: GestureCategory | undefined
): number[] {
  const pts = worldLm && worldLm.length === 21 ? worldLm : lm2d;
  const wrist = pts[0];
  const handScale = Math.max(0.03, dist3(wrist, pts[9]), dist3(pts[5], pts[17]));

  // Thumb 3D anatomy: distances to pinky MCP (#17), middle MCP (#9), index MCP (#5) + MCP & IP 3D angles
  const dPinky = dist3(pts[4], pts[17]) / handScale;
  const dMidMcp = dist3(pts[4], pts[9]) / handScale;
  const dIdxMcp = dist3(pts[4], pts[5]) / handScale;
  const thumbMcpDeg = angle3Deg(pts[1], pts[2], pts[3]);
  const thumbIpDeg = angle3Deg(pts[2], pts[3], pts[4]);

  const acrossScore = ((1.26 - dPinky) / (1.26 - 0.52)) * 100;
  const midScore = ((1.02 - dMidMcp) / (1.02 - 0.40)) * 100;
  const idxGapScore = ((0.78 - dIdxMcp) / (0.78 - 0.34)) * 100;
  const thumbAngleScore = (((172 - thumbMcpDeg) * 0.45 + (170 - thumbIpDeg) * 0.55) / 48) * 100;

  let thumb = clampPct(
    clampPct(acrossScore) * 0.36 +
      clampPct(midScore) * 0.32 +
      clampPct(idxGapScore) * 0.14 +
      clampPct(thumbAngleScore) * 0.18
  );

  // Remaining 4 fingers: 3D MCP/PIP/DIP bone angles + 3D tip-to-wrist ratio
  const chains: [number, number, number, number][] = [
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
  ];

  const fingers = chains.map(([mcp, pip, dip, tip]) => {
    const baseLen = Math.max(0.025, dist3(wrist, pts[mcp]));
    const tipRatio = dist3(wrist, pts[tip]) / baseLen;
    const ratioFlex = clampPct(((1.88 - tipRatio) / (1.88 - 0.94)) * 100);

    const mcpDeg = angle3Deg(wrist, pts[mcp], pts[pip]);
    const pipDeg = angle3Deg(pts[mcp], pts[pip], pts[dip]);
    const dipDeg = angle3Deg(pts[pip], pts[dip], pts[tip]);
    const avgBend = (175 - mcpDeg) * 0.25 + (175 - pipDeg) * 0.45 + (175 - dipDeg) * 0.30;
    const angleFlex = clampPct((avgBend / 85) * 100);

    return clampPct(ratioFlex * 0.45 + angleFlex * 0.55);
  });

  // Fuse with MediaPipe neural GestureRecognizer confidence when clear (fixes 2D thumb occlusion)
  const cat = topNeuralGesture?.categoryName ?? "";
  const score = topNeuralGesture?.score ?? 0;
  if (score >= 0.55) {
    if (cat === "Thumb_Up" || cat === "Thumb_Down") {
      thumb = 0;
      fingers[0] = Math.max(fingers[0], 85);
      fingers[1] = Math.max(fingers[1], 85);
      fingers[2] = Math.max(fingers[2], 85);
      fingers[3] = Math.max(fingers[3], 85);
    } else if (cat === "Open_Palm") {
      thumb = Math.min(thumb, 15);
      for (let i = 0; i < 4; i++) fingers[i] = Math.min(fingers[i], 15);
    } else if (cat === "Closed_Fist") {
      thumb = Math.max(thumb, 85);
      for (let i = 0; i < 4; i++) fingers[i] = Math.max(fingers[i], 85);
    } else if (cat === "ILoveYou") {
      thumb = Math.min(thumb, 15);
      fingers[0] = Math.min(fingers[0], 15);
      fingers[1] = Math.max(fingers[1], 85);
      fingers[2] = Math.max(fingers[2], 85);
      fingers[3] = Math.min(fingers[3], 15);
    } else if (cat === "Pointing_Up") {
      thumb = Math.max(thumb, 80);
      fingers[0] = Math.min(fingers[0], 15);
      fingers[1] = Math.max(fingers[1], 85);
      fingers[2] = Math.max(fingers[2], 85);
      fingers[3] = Math.max(fingers[3], 85);
    } else if (cat === "Victory") {
      thumb = Math.max(thumb, 80);
      fingers[0] = Math.min(fingers[0], 15);
      fingers[1] = Math.min(fingers[1], 15);
      fingers[2] = Math.max(fingers[2], 85);
      fingers[3] = Math.max(fingers[3], 85);
    }
  }

  return [thumb, fingers[0], fingers[1], fingers[2], fingers[3]];
}

function classifyPose(
  pose: number[],
  gestures: GestureItem[],
  topNeural?: GestureCategory
): DetectedMatch | null {
  const neuralToId: Record<string, string> = {
    Open_Palm: "OPEN_HAND",
    Closed_Fist: "FIST",
    Pointing_Up: "POINT_INDEX",
    Victory: "TWO_FINGERS",
    Thumb_Up: "THUMB_UP",
    ILoveYou: "ILY_SHAPE",
  };

  if (topNeural && (topNeural.score ?? 0) >= 0.7 && neuralToId[topNeural.categoryName ?? ""]) {
    const mapped = gestures.find((g) => g.gesture_id === neuralToId[topNeural.categoryName!]);
    if (mapped) {
      return {
        gestureId: mapped.gesture_id,
        nameAr: mapped.name_ar,
        nameEn: mapped.name_en,
        handshape: mapped.handshape,
        confidence: Math.min(1, topNeural.score ?? 0.85),
      };
    }
  }

  let best: DetectedMatch | null = null;
  for (const g of gestures) {
    const tp = g.target_pose;
    if (!tp) continue;
    const target = [tp.thumb ?? 0, tp.index ?? 0, tp.middle ?? 0, tp.ring ?? 0, tp.little ?? 0];
    const rmse = Math.sqrt(target.reduce((sum, val, i) => sum + (val - pose[i]) ** 2, 0) / 5);
    const conf = Math.max(0, Math.min(1, 1 - rmse / 55));
    if (conf >= 0.74 && (!best || conf > best.confidence)) {
      best = {
        gestureId: g.gesture_id,
        nameAr: g.name_ar,
        nameEn: g.name_en,
        handshape: g.handshape,
        confidence: conf,
      };
    }
  }
  return best;
}

export default function CameraSignTracker({ gestures, online, feedback, onCameraPose }: CameraSignTrackerProps) {
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [quantizeMode, setQuantizeMode] = useState<"3state" | "binary">("3state");
  const [holdSec, setHoldSec] = useState<number>(1.5);
  const [syncHardware, setSyncHardware] = useState(true);
  const [delegateUsed, setDelegateUsed] = useState<string>("");
  const [error, setError] = useState("");
  const [livePose, setLivePose] = useState<number[]>([0, 0, 0, 0, 0]);
  const [recognized, setRecognized] = useState<DetectedMatch | null>(null);
  const [capturedSign, setCapturedSign] = useState<DetectedMatch | null>(null);
  const [capturedPose, setCapturedPose] = useState<number[] | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [captureStatus, setCaptureStatus] = useState<string>("IDLE");
  const [handedLabel, setHandedLabel] = useState<string>("STANDBY");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognizerRef = useRef<{
    recognizeForVideo: (v: HTMLVideoElement, ts: number) => GestureRecognizerOutput;
    close?: () => void;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const smoothRef = useRef<number[]>([0, 0, 0, 0, 0]);

  // Steady-hold tracking refs
  const prevLandmarksRef = useRef<Landmark[] | null>(null);
  const steadyKeyRef = useRef<string>("");
  const steadySinceRef = useRef<number>(0);
  const lastDispatchedKeyRef = useRef<string>("");
  const lastHandSeenAtRef = useRef<number>(0);

  const gesturesRef = useRef(gestures);
  const syncRef = useRef(syncHardware);
  const onlineRef = useRef(online);
  const mirrorRef = useRef(mirrored);
  const qModeRef = useRef(quantizeMode);
  const holdSecRef = useRef(holdSec);
  const callbackRef = useRef(onCameraPose);

  gesturesRef.current = gestures;
  syncRef.current = syncHardware;
  onlineRef.current = online;
  mirrorRef.current = mirrored;
  qModeRef.current = quantizeMode;
  holdSecRef.current = holdSec;
  callbackRef.current = onCameraPose;

  const resetSteadyTracker = useCallback(() => {
    prevLandmarksRef.current = null;
    steadyKeyRef.current = "";
    steadySinceRef.current = 0;
    lastDispatchedKeyRef.current = "";
    setHoldProgress(0);
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    resetSteadyTracker();
    setActive(false);
    setLoading(false);
    setHandedLabel("STANDBY");
    setCaptureStatus("IDLE");
  }, [resetSteadyTracker]);

  useEffect(() => {
    return () => {
      stopCamera();
      try {
        recognizerRef.current?.close?.();
      } catch {
      }
    };
  }, [stopCamera]);

  const manualCaptureNow = async () => {
    if (!active) return;
    const shouldSync = syncRef.current;
    setCapturedSign(recognized);
    setCapturedPose([...livePose]);
    setCaptureStatus(shouldSync ? "SENDING POSE TO ESP32..." : "CAPTURED TO 3D PREVIEW");
    const res = await callbackRef.current(livePose, recognized, shouldSync, true);
    if (!shouldSync) {
      setCaptureStatus("CAPTURED TO 3D PREVIEW");
    } else if (res?.ok) {
      setCaptureStatus("CAPTURED & QUEUED ON ESP32");
    } else {
      setCaptureStatus(`3D PREVIEW · ${(res?.detail || res?.status || "ESP32 OFFLINE").toUpperCase()}`);
    }
  };

  const startCamera = async () => {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Camera access requires HTTPS and a modern browser with getUserMedia support.");
      return;
    }
    setLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;

      if (!recognizerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        try {
          recognizerRef.current = await vision.GestureRecognizer.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MEDIAPIPE_GESTURE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          setDelegateUsed("3D+NEURAL · GPU");
        } catch {
          recognizerRef.current = await vision.GestureRecognizer.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MEDIAPIPE_GESTURE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          setDelegateUsed("3D+NEURAL · CPU");
        }
      }

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();
      resetSteadyTracker();
      setActive(true);
      setLoading(false);
      setCaptureStatus("SHOW HAND & HOLD STEADY");

      let lastVideoTime = -1;
      let lastTs = 0;
      const tick = () => {
        const vid = videoRef.current;
        const cvs = canvasRef.current;
        const engine = recognizerRef.current;
        if (!vid || !cvs || !engine || !streamRef.current) return;

        if (vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
          lastVideoTime = vid.currentTime;
          if (cvs.width !== vid.videoWidth || cvs.height !== vid.videoHeight) {
            cvs.width = vid.videoWidth || 640;
            cvs.height = vid.videoHeight || 480;
          }

          const nowMs = performance.now();
          const nowTs = Math.max(lastTs + 1, Math.round(nowMs));
          lastTs = nowTs;
          const result = engine.recognizeForVideo(vid, nowTs);
          const ctx = cvs.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, cvs.width, cvs.height);
          }

          const hands = result.landmarks ?? [];
          if (hands.length > 0) {
            lastHandSeenAtRef.current = nowMs;
            let chosenIdx = 0;
            const hd = result.handednesses ?? [];
            const rightIdx = hd.findIndex((h) => h?.[0]?.categoryName === "Right");
            if (rightIdx >= 0) chosenIdx = rightIdx;

            const lm = hands[chosenIdx];
            const worldLm = result.worldLandmarks?.[chosenIdx];
            const topGesture = result.gestures?.[chosenIdx]?.[0];
            const cat = hd[chosenIdx]?.[0]?.categoryName ?? "Hand";
            setHandedLabel(
              topGesture?.categoryName && topGesture.categoryName !== "None"
                ? `${cat.toUpperCase()} · ${topGesture.categoryName.toUpperCase()}`
                : `${cat.toUpperCase()} HAND LOCKED`
            );

            // Compute frame-to-frame hand jitter across wrist & fingertips
            let maxMove = 0;
            if (prevLandmarksRef.current && prevLandmarksRef.current.length === 21) {
              for (const idx of [0, 4, 8, 12, 16, 20]) {
                maxMove = Math.max(maxMove, dist2(lm[idx], prevLandmarksRef.current[idx]));
              }
            }
            prevLandmarksRef.current = lm.map((p) => ({ x: p.x, y: p.y, z: p.z }));

            const raw = computeRightHandFlexion3D(lm, worldLm, topGesture);
            const smoothed = raw.map((v, i) => {
              const prev = smoothRef.current[i] ?? v;
              const next = prev * 0.5 + v * 0.5;
              smoothRef.current[i] = next;
              return quantizeFlexion(next, qModeRef.current);
            });
            setLivePose(smoothed);
            const match = classifyPose(smoothed, gesturesRef.current, topGesture);
            setRecognized(match);

            // Steady-hold capture state machine
            const key = `${smoothed.join(",")}|${match?.gestureId ?? "CUSTOM"}`;
            const holdWindowMs = holdSecRef.current * 1000;
            if (maxMove > MAX_HAND_JITTER || key !== steadyKeyRef.current) {
              steadyKeyRef.current = key;
              steadySinceRef.current = nowMs;
              setHoldProgress(0);
              if (lastDispatchedKeyRef.current !== key) {
                setCaptureStatus(maxMove > MAX_HAND_JITTER ? "STABILIZING HAND..." : "HOLD STILL TO CAPTURE");
              }
            } else {
              const heldMs = nowMs - steadySinceRef.current;
              const ratio = Math.min(1, heldMs / holdWindowMs);
              setHoldProgress(ratio);

              if (ratio >= 1 && lastDispatchedKeyRef.current !== key) {
                lastDispatchedKeyRef.current = key;
                const shouldSync = syncRef.current;
                setCapturedSign(match);
                setCapturedPose(smoothed);
                setCaptureStatus(shouldSync ? "SENDING TO ESP32..." : "CAPTURED TO 3D PREVIEW");
                void callbackRef.current(smoothed, match, shouldSync, true).then((res) => {
                  if (!shouldSync) {
                    setCaptureStatus("CAPTURED TO 3D PREVIEW");
                  } else if (res?.ok) {
                    setCaptureStatus("CAPTURED & QUEUED ON ESP32");
                  } else if (res?.status === "busy") {
                    lastDispatchedKeyRef.current = "";
                    steadySinceRef.current = performance.now() - Math.max(0, holdWindowMs - 900);
                    setCaptureStatus("ESP32 BUSY · RETRYING...");
                  } else {
                    setCaptureStatus(`3D PREVIEW · ${(res?.detail || res?.status || "ESP32 OFFLINE").toUpperCase()}`);
                  }
                });
              } else if (lastDispatchedKeyRef.current === key) {
                setCaptureStatus("LOCKED · CHANGE SIGN FOR NEXT CAPTURE");
              } else {
                setCaptureStatus(`HOLD STEADY ${(heldMs / 1000).toFixed(1)}S / ${holdSecRef.current.toFixed(1)}S`);
              }
            }

            // Draw landmarks and thumb highlight on canvas
            if (ctx) {
              ctx.strokeStyle = "#00F0FF";
              ctx.lineWidth = 2.5;
              for (const [a, b] of HAND_CONNECTIONS) {
                const pa = lm[a];
                const pb = lm[b];
                if (!pa || !pb) continue;
                const ax = (mirrorRef.current ? 1 - pa.x : pa.x) * cvs.width;
                const ay = pa.y * cvs.height;
                const bx = (mirrorRef.current ? 1 - pb.x : pb.x) * cvs.width;
                const by = pb.y * cvs.height;
                ctx.beginPath();
                ctx.moveTo(ax, ay);
                ctx.lineTo(bx, by);
                ctx.stroke();
              }
              for (let idx = 0; idx < lm.length; idx++) {
                const p = lm[idx];
                const px = (mirrorRef.current ? 1 - p.x : p.x) * cvs.width;
                const py = p.y * cvs.height;
                ctx.fillStyle = idx <= 4 ? "#F59E0B" : "#10B981";
                ctx.beginPath();
                ctx.arc(px, py, idx === 4 ? 5.5 : 4, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } else {
            setHandedLabel("SHOW HAND IN FRAME");
            if (nowMs - lastHandSeenAtRef.current > 450) {
              resetSteadyTracker();
              setCaptureStatus("WAITING FOR HAND");
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      setError(err instanceof Error ? err.message : "Failed to initialize webcam or MediaPipe GestureRecognizer.");
    }
  };

  const cycleHoldDuration = () => {
    const idx = HOLD_OPTIONS_SEC.indexOf(holdSec as (typeof HOLD_OPTIONS_SEC)[number]);
    setHoldSec(HOLD_OPTIONS_SEC[(idx + 1) % HOLD_OPTIONS_SEC.length]);
  };

  return (
    <section className="section-block">
      <div className="finger-test-head">
        <div className="section-head">
          <span className="section-kicker mono">
            <Camera size={12} strokeWidth={1.5} />
            <span>VISION // 3D GESTURE RECOGNIZER &amp; STEADY CAPTURE</span>
          </span>
          <h2>Camera Hand Tracking &amp; Steady-Hold Sign Capture</h2>
          <p className="sub">
            MediaPipe GestureRecognizer (3D worldLandmarks + neural classifier) for accurate thumb &amp; finger tracking.
            Hold a sign steady for {holdSec.toFixed(1)}s to capture and dispatch once to 3D &amp; ESP32 without jitter.
          </p>
        </div>

        <div className="finger-test-toolbar">
          <button
            type="button"
            className="btn-chip active"
            onClick={cycleHoldDuration}
            title="Required steady hold duration before capturing & sending a sign to ESP32"
          >
            <Clock size={12} strokeWidth={1.5} />
            <span className="mono">STEADY HOLD: {holdSec.toFixed(1)}S</span>
          </button>
          <button
            type="button"
            className="btn-chip active"
            onClick={() => setQuantizeMode((m) => (m === "3state" ? "binary" : "3state"))}
            title="Switch between 3 discrete states (0/50/100%) and 2 binary states (0/100%)"
          >
            <Sliders size={12} strokeWidth={1.5} />
            <span className="mono">{quantizeMode === "3state" ? "LEVELS: 0/50/100" : "LEVELS: 0/100"}</span>
          </button>
          <button type="button" className={`btn-chip ${mirrored ? "active" : ""}`} onClick={() => setMirrored((m) => !m)}>
            <FlipHorizontal2 size={12} strokeWidth={1.5} />
            <span className="mono">MIRROR: {mirrored ? "ON" : "OFF"}</span>
          </button>
          <button
            type="button"
            className={`btn-chip ${syncHardware ? "active" : ""}`}
            title={
              online
                ? "Automatically send steady-captured sign to ESP32"
                : "Auto-send armed (will attempt ESP32 dispatch whenever a sign is captured)"
            }
            onClick={() => setSyncHardware((s) => !s)}
          >
            <Radio size={12} strokeWidth={1.5} />
            <span className="mono">ESP AUTO-SEND: {syncHardware ? "ON" : "OFF"}</span>
          </button>
          {active ? (
            <>
              <button type="button" className="btn-ghost sm" onClick={manualCaptureNow}>
                <span>Capture Now</span>
              </button>
              <button type="button" className="btn-estop" onClick={stopCamera}>
                <CameraOff size={13} strokeWidth={1.5} />
                <span>Stop Camera</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary sm" onClick={startCamera} disabled={loading}>
              <Camera size={13} strokeWidth={1.5} />
              <span>{loading ? "Loading 3D Model..." : "Start Camera Tracking"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="camera-grid">
        <div className="camera-stage">
          <video
            ref={videoRef}
            playsInline
            muted
            className={mirrored ? "cam-video mirrored" : "cam-video"}
          />
          <canvas ref={canvasRef} className="cam-overlay" />
          <div className="hud-corner hud-top-left mono">
            {handedLabel}{delegateUsed && active ? ` · ${delegateUsed}` : ""}
          </div>
          {recognized && active && (
            <div className="hud-corner hud-top-right mono">
              {recognized.gestureId} · {Math.round(recognized.confidence * 100)}%
            </div>
          )}
          {active && (
            <div className="cam-hold-hud">
              <div className="cam-hold-label mono">
                <span>{captureStatus}</span>
                <span>{Math.round(holdProgress * 100)}%</span>
              </div>
              <div className="finger-bar-track">
                <div
                  className="finger-bar-fill"
                  style={{
                    width: `${Math.round(holdProgress * 100)}%`,
                    background: holdProgress >= 1 ? "var(--emerald)" : "var(--cyan)",
                  }}
                />
              </div>
            </div>
          )}
          {!active && !loading && (
            <div className="cam-empty mono">
              <span>CAMERA STANDBY · CLICK START CAMERA TRACKING FOR 3D WORLD-LANDMARK + THUMB DETECTION</span>
            </div>
          )}
        </div>

        <div className="bento-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Sparkles size={15} strokeWidth={1.5} />
              <span>Vision Sign Classifier</span>
            </h3>
            <span className="mono badge-soft">{active ? `HOLD ${holdSec.toFixed(1)}S GATE` : "IDLE"}</span>
          </div>

          <div className="cam-readout-box">
            <span className="mono muted-text" style={{ fontSize: 10 }}>
              {capturedPose ? "LAST CAPTURED & DISPATCHED SIGN" : "LIVE DETECTED RIGHT-HAND SIGN"}
            </span>
            <div className="cam-sign-title" dir="auto">
              {(capturedSign ?? recognized)
                ? `${(capturedSign ?? recognized)!.nameAr} — ${(capturedSign ?? recognized)!.nameEn}`
                : active
                  ? "Hold hand steady for capture..."
                  : "Waiting for camera"}
            </div>
            <div className="mono muted-text" style={{ fontSize: 11 }}>
              {recognized
                ? `LIVE: ${recognized.gestureId} (${Math.round(recognized.confidence * 100)}%) · T:${livePose[0]} I:${livePose[1]} M:${livePose[2]} R:${livePose[3]} L:${livePose[4]}%`
                : "Matches quantized states (0% open · 50% half · 100% fist)"}
            </div>
          </div>

          <div className="telemetry-list">
            {FINGER_SPECS.map((f) => {
              const pct = livePose[f.index] ?? 0;
              return (
                <div key={f.key} className="cam-bar-row">
                  <span className="mono" style={{ width: 64, fontSize: 11 }}>{f.name}</span>
                  <div className="finger-bar-track" style={{ flex: 1 }}>
                    <div className="finger-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="mono" style={{ width: 42, textAlign: "right", fontSize: 11 }}>{pct}%</span>
                </div>
              );
            })}
          </div>

          {(error || (active && feedback)) && (
            <div className="feedback-bar mono" role="status">
              {error || feedback}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
