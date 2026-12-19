"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, FlipHorizontal2, Radio, Sliders, Sparkles } from "lucide-react";
import { FINGER_SPECS } from "@/lib/fingers";
import type { GestureItem } from "@/hooks/useHandConsole";

interface Landmark {
  x: number;
  y: number;
  z?: number;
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
  onCameraPose: (pose: number[], detected: DetectedMatch | null, syncToHardware: boolean) => void;
}

const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
const MEDIAPIPE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angle2Deg(a: Landmark, b: Landmark, c: Landmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-6 || m2 < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/** Quantize continuous tracking flexion to strict hardware-executable discrete states. */
function quantizeFlexion(pct: number, mode: "3state" | "binary"): number {
  if (mode === "binary") return pct >= 48 ? 100 : 0;
  if (pct < 28) return 0;
  if (pct < 68) return 50;
  return 100;
}

function computeRightHandFlexion(lm: Landmark[]): number[] {
  const wrist = lm[0];
  const palmWidth = Math.max(0.03, dist2(lm[5], lm[17]));

  // Thumb: combine thumb-tip distance across palm to pinky MCP & index MCP + IP angle
  const acrossRatio = dist2(lm[4], lm[17]) / palmWidth;
  const ipAngle = angle2Deg(lm[2], lm[3], lm[4]); // ~170 when straight, <135 when bent
  const thumbDistScore = ((1.22 - acrossRatio) / (1.22 - 0.58)) * 100;
  const thumbAngleScore = ((170 - ipAngle) / (170 - 115)) * 100;
  const thumb = clampPct(thumbDistScore * 0.72 + thumbAngleScore * 0.28);

  // Fingers: 2D joint angles (PIP + DIP) + tip-to-wrist vs MCP-to-wrist extension ratio
  const chains: [number, number, number, number][] = [
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
  ];

  const fingerFlex = chains.map(([mcp, pip, dip, tip]) => {
    const baseLen = Math.max(0.03, dist2(wrist, lm[mcp]));
    const tipRatio = dist2(wrist, lm[tip]) / baseLen; // ~1.9-2.1 extended, ~0.8-1.15 closed
    const ratioFlex = ((1.85 - tipRatio) / (1.85 - 1.0)) * 100;

    const pipDeg = angle2Deg(lm[mcp], lm[pip], lm[dip]);
    const dipDeg = angle2Deg(lm[pip], lm[dip], lm[tip]);
    const avgBend = ((175 - pipDeg) + (175 - dipDeg)) * 0.5;
    const angleFlex = (avgBend / 95) * 100;

    return clampPct(ratioFlex * 0.55 + angleFlex * 0.45);
  });

  return [thumb, ...fingerFlex];
}

function classifyPose(pose: number[], gestures: GestureItem[]): DetectedMatch | null {
  let best: DetectedMatch | null = null;
  for (const g of gestures) {
    const tp = g.target_pose;
    if (!tp) continue;
    const target = [tp.thumb ?? 0, tp.index ?? 0, tp.middle ?? 0, tp.ring ?? 0, tp.little ?? 0];
    const rmse = Math.sqrt(target.reduce((sum, val, i) => sum + (val - pose[i]) ** 2, 0) / 5);
    const conf = Math.max(0, Math.min(1, 1 - rmse / 55));
    if (conf >= 0.72 && (!best || conf > best.confidence)) {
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

export default function CameraSignTracker({ gestures, online, onCameraPose }: CameraSignTrackerProps) {
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mirrored, setMirrored] = useState(true);
  const [quantizeMode, setQuantizeMode] = useState<"3state" | "binary">("3state");
  const [syncHardware, setSyncHardware] = useState(false);
  const [delegateUsed, setDelegateUsed] = useState<string>("");
  const [error, setError] = useState("");
  const [livePose, setLivePose] = useState<number[]>([0, 0, 0, 0, 0]);
  const [recognized, setRecognized] = useState<DetectedMatch | null>(null);
  const [handedLabel, setHandedLabel] = useState<string>("STANDBY");

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<{
    detectForVideo: (v: HTMLVideoElement, ts: number) => { landmarks?: Landmark[][]; handednesses?: { categoryName?: string }[][] };
    close?: () => void;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const smoothRef = useRef<number[]>([0, 0, 0, 0, 0]);
  const gesturesRef = useRef(gestures);
  const syncRef = useRef(syncHardware);
  const mirrorRef = useRef(mirrored);
  const qModeRef = useRef(quantizeMode);
  const callbackRef = useRef(onCameraPose);

  gesturesRef.current = gestures;
  syncRef.current = syncHardware;
  mirrorRef.current = mirrored;
  qModeRef.current = quantizeMode;
  callbackRef.current = onCameraPose;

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
    setActive(false);
    setLoading(false);
    setHandedLabel("STANDBY");
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      try {
        landmarkerRef.current?.close?.();
      } catch {
      }
    };
  }, [stopCamera]);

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

      if (!landmarkerRef.current) {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        try {
          landmarkerRef.current = await vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MEDIAPIPE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
          setDelegateUsed("GPU");
        } catch {
          landmarkerRef.current = await vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MEDIAPIPE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
          setDelegateUsed("CPU");
        }
      }

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();
      setActive(true);
      setLoading(false);

      let lastVideoTime = -1;
      let lastTs = 0;
      const tick = () => {
        const vid = videoRef.current;
        const cvs = canvasRef.current;
        const lmEngine = landmarkerRef.current;
        if (!vid || !cvs || !lmEngine || !streamRef.current) return;

        if (vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
          lastVideoTime = vid.currentTime;
          if (cvs.width !== vid.videoWidth || cvs.height !== vid.videoHeight) {
            cvs.width = vid.videoWidth || 640;
            cvs.height = vid.videoHeight || 480;
          }

          const nowTs = Math.max(lastTs + 1, Math.round(performance.now()));
          lastTs = nowTs;
          const result = lmEngine.detectForVideo(vid, nowTs);
          const ctx = cvs.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, cvs.width, cvs.height);
          }

          const hands = result.landmarks ?? [];
          if (hands.length > 0) {
            let chosenIdx = 0;
            const hd = result.handednesses ?? [];
            const rightIdx = hd.findIndex((h) => h?.[0]?.categoryName === "Right");
            if (rightIdx >= 0) chosenIdx = rightIdx;

            const lm = hands[chosenIdx];
            const cat = hd[chosenIdx]?.[0]?.categoryName ?? "Hand";
            setHandedLabel(`${cat.toUpperCase()} HAND LOCKED`);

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
              ctx.fillStyle = "#10B981";
              for (const p of lm) {
                const px = (mirrorRef.current ? 1 - p.x : p.x) * cvs.width;
                const py = p.y * cvs.height;
                ctx.beginPath();
                ctx.arc(px, py, 4, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            const raw = computeRightHandFlexion(lm);
            const smoothed = raw.map((v, i) => {
              const prev = smoothRef.current[i] ?? v;
              const next = prev * 0.55 + v * 0.45;
              smoothRef.current[i] = next;
              return quantizeFlexion(next, qModeRef.current);
            });
            setLivePose(smoothed);
            const match = classifyPose(smoothed, gesturesRef.current);
            setRecognized(match);
            callbackRef.current(smoothed, match, syncRef.current);
          } else {
            setHandedLabel("SHOW HAND IN FRAME");
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      setError(err instanceof Error ? err.message : "Failed to initialize webcam or MediaPipe HandLandmarker.");
    }
  };

  return (
    <section className="section-block">
      <div className="finger-test-head">
        <div className="section-head">
          <span className="section-kicker mono">
            <Camera size={12} strokeWidth={1.5} />
            <span>VISION // CAMERA-TO-HAND &amp; SIGN RECOGNITION</span>
          </span>
          <h2>Live Camera Mirroring &amp; Sign Classifier</h2>
          <p className="sub">
            MediaPipe v1.5.0 hand landmark tracking snapped to discrete servo states (0% open · 50% half · 100% closed),
            classifying right-hand signs and mirroring to 3D / ESP32.
          </p>
        </div>

        <div className="finger-test-toolbar">
          <button
            type="button"
            className="btn-chip active"
            onClick={() => setQuantizeMode((m) => (m === "3state" ? "binary" : "3state"))}
            title="Switch between 3 discrete states (0/50/100%) and 2 binary states (0/100%)"
          >
            <Sliders size={12} strokeWidth={1.5} />
            <span className="mono">{quantizeMode === "3state" ? "LEVELS: 0 / 50 / 100%" : "LEVELS: 0 / 100%"}</span>
          </button>
          <button type="button" className={`btn-chip ${mirrored ? "active" : ""}`} onClick={() => setMirrored((m) => !m)}>
            <FlipHorizontal2 size={12} strokeWidth={1.5} />
            <span className="mono">MIRROR CAM: {mirrored ? "ON" : "OFF"}</span>
          </button>
          <button
            type="button"
            className={`btn-chip ${syncHardware ? "active" : ""}`}
            disabled={!online}
            title={online ? "Stream throttled poses to connected ESP32" : "Connect ESP32 first to stream live hardware poses"}
            onClick={() => setSyncHardware((s) => !s)}
          >
            <Radio size={12} strokeWidth={1.5} />
            <span className="mono">HW SYNC: {syncHardware && online ? "ON" : "OFF"}</span>
          </button>
          {active ? (
            <button type="button" className="btn-estop" onClick={stopCamera}>
              <CameraOff size={13} strokeWidth={1.5} />
              <span>Stop Camera</span>
            </button>
          ) : (
            <button type="button" className="btn-primary sm" onClick={startCamera} disabled={loading}>
              <Camera size={13} strokeWidth={1.5} />
              <span>{loading ? "Loading WASM..." : "Start Camera Tracking"}</span>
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
          {!active && !loading && (
            <div className="cam-empty mono">
              <span>CAMERA STANDBY · CLICK START CAMERA TRACKING TO ENABLE MEDIAPIPE 21-PT LANDMARKS</span>
            </div>
          )}
        </div>

        <div className="bento-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Sparkles size={15} strokeWidth={1.5} />
              <span>Vision Sign Classifier</span>
            </h3>
            <span className="mono badge-soft">{active ? "LIVE 21-PT LANDMARKS" : "IDLE"}</span>
          </div>

          <div className="cam-readout-box">
            <span className="mono muted-text" style={{ fontSize: 10 }}>DETECTED RIGHT-HAND SIGN</span>
            <div className="cam-sign-title" dir="auto">
              {recognized ? `${recognized.nameAr} — ${recognized.nameEn}` : active ? "Scanning handshape..." : "Waiting for camera"}
            </div>
            <div className="mono muted-text" style={{ fontSize: 11 }}>
              {recognized
                ? `${recognized.gestureId} · ${Math.round(recognized.confidence * 100)}% MATCH`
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

          {error && <div className="feedback-bar mono">{error}</div>}
        </div>
      </div>
    </section>
  );
}
