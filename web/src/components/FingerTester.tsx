"use client";

import { useRef, useState } from "react";
import { Play, Radio, Send, SlidersHorizontal } from "lucide-react";
import { FINGER_SPECS } from "@/lib/fingers";

interface FingerTesterProps {
  activePose: number[];
  sliderPose: number[];
  moveMs: number;
  holdMs: number;
  busy: boolean;
  online: boolean;
  isExecuting?: boolean;
  feedback: string;
  onMoveMsChange: (v: number) => void;
  onHoldMsChange: (v: number) => void;
  onSliderChange: (nextPose: number[]) => void;
  onSendPose: (overridePose?: number[]) => void;
  onTestFinger: (
    fingerIndex: number,
    percent: number,
    options?: { isolate?: boolean; autoReturn?: boolean; moveMsOverride?: number; holdMsOverride?: number }
  ) => void;
}

export default function FingerTester({
  activePose,
  sliderPose,
  moveMs,
  holdMs,
  busy,
  online,
  isExecuting = false,
  feedback,
  onMoveMsChange,
  onHoldMsChange,
  onSliderChange,
  onSendPose,
  onTestFinger,
}: FingerTesterProps) {
  const [isolate, setIsolate] = useState(true);
  const [autoSendSlider, setAutoSendSlider] = useState(true);
  const sliderDirtyRef = useRef(false);
  const latestPoseRef = useRef<number[]>(sliderPose);
  latestPoseRef.current = sliderPose;

  const commitSliderToHardware = (fingerIndex: number) => {
    if (!autoSendSlider || !sliderDirtyRef.current) return;
    sliderDirtyRef.current = false;
    const latestPct = Math.round(latestPoseRef.current[fingerIndex] ?? 0);
    onTestFinger(fingerIndex, latestPct, { isolate });
  };

  return (
    <section id="telemetry" className="section-block">
      <div className="finger-test-head">
        <div className="section-head">
          <span className="section-kicker mono">
            <SlidersHorizontal size={12} strokeWidth={1.5} />
            <span>TELEMETRY &amp; ACTUATION // MERGED CHANNEL CONTROL</span>
          </span>
          <h2>Per-Finger Actuation &amp; Flexion Control</h2>
          <p className="sub">
            Right-hand anatomical order (Thumb → Index → Middle → Ring → Pinky) mapped 1:1 to PCA9685 channels
            (CH0 · CH1 · CH2 · CH3 · CH4) using discrete flexion percentages (0% open · 50% half · 100% closed).
          </p>
        </div>

        <div className="finger-test-toolbar">
          <span className="mono badge-soft">
            {online && isExecuting ? "LIVE HARDWARE" : online ? "ESP READY" : "60 FPS 3D"}
          </span>
          <button
            type="button"
            className={`btn-chip ${autoSendSlider ? "active" : ""}`}
            onClick={() => setAutoSendSlider((prev) => !prev)}
            title="When ON, releasing any finger slider automatically sends the pose to the ESP32"
          >
            <Radio size={11} strokeWidth={1.5} />
            <span className="mono">SLIDER AUTO-SEND: {autoSendSlider ? "ON" : "OFF"}</span>
          </button>
          <button
            type="button"
            className={`btn-chip ${isolate ? "active" : ""}`}
            onClick={() => setIsolate((prev) => !prev)}
            title="When ON, testing one finger resets the other four to 0% open"
          >
            <span className="mono">ISOLATE: {isolate ? "ON" : "OFF"}</span>
          </button>
          <button type="button" className="btn-ghost sm" disabled={busy} onClick={() => onSendPose([0, 0, 0, 0, 0])}>
            All Open (0%)
          </button>
          <button type="button" className="btn-ghost sm" disabled={busy} onClick={() => onSendPose([50, 50, 50, 50, 50])}>
            All Half (50%)
          </button>
          <button type="button" className="btn-ghost sm" disabled={busy} onClick={() => onSendPose([100, 100, 100, 100, 100])}>
            All Close (100%)
          </button>
        </div>
      </div>

      <div className="finger-timing-bar">
        <div className="finger-timing-fields">
          <label className="mono">
            MOVE (MS)
            <input
              type="number"
              min={500}
              max={5000}
              step={50}
              value={moveMs}
              onChange={(e) => onMoveMsChange(Number(e.target.value))}
            />
          </label>
          <label className="mono">
            HOLD (MS)
            <input
              type="number"
              min={0}
              max={5000}
              step={100}
              value={holdMs}
              onChange={(e) => onHoldMsChange(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="finger-target-summary mono">
          <span className="muted-text">TARGET POSE</span>
          <strong>
            T:{Math.round(sliderPose[0] ?? 0)}% · I:{Math.round(sliderPose[1] ?? 0)}% · M:{Math.round(sliderPose[2] ?? 0)}%
            · R:{Math.round(sliderPose[3] ?? 0)}% · L:{Math.round(sliderPose[4] ?? 0)}%
          </strong>
        </div>

        <button type="button" className="btn-primary sm" disabled={busy} onClick={() => onSendPose()}>
          <Send size={12} strokeWidth={1.5} />
          <span>Actuate Combined Pose</span>
        </button>
      </div>

      <div className="finger-test-grid">
        {FINGER_SPECS.map((f) => {
          const livePct = Math.round(activePose[f.index] ?? 0);
          const targetPct = Math.round(sliderPose[f.index] ?? 0);
          const stateLabel =
            livePct === 0 ? "OPEN" : livePct === 100 ? "CLOSED" : livePct === 50 ? "HALF" : "FLEX";

          return (
            <article key={f.key} className="finger-card">
              <div className="finger-card-top">
                <div>
                  <div className="finger-title-row">
                    <h3>{f.name}</h3>
                    <span className="finger-ar" dir="rtl">{f.nameAr}</span>
                  </div>
                  <span className="mono muted-text" style={{ fontSize: 10 }}>
                    {online ? "LIVE HARDWARE + 3D" : "3D SIM SYNC"}
                  </span>
                </div>
                <span className="badge-soft mono">{f.channel}</span>
              </div>

              <div className="finger-meter">
                <div className="finger-readout mono">
                  <span className="finger-deg">{livePct}%</span>
                  <span className="muted-text">{stateLabel}</span>
                </div>
                <div className="finger-bar-track" aria-hidden="true">
                  <div className="finger-bar-fill" style={{ width: `${livePct}%` }} />
                </div>
              </div>

              <div className="finger-slider-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={targetPct}
                  aria-label={`${f.name} target flexion percentage slider`}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const next = isolate ? [0, 0, 0, 0, 0] : [...sliderPose];
                    next[f.index] = nextVal;
                    latestPoseRef.current = next;
                    sliderDirtyRef.current = true;
                    onSliderChange(next);
                  }}
                  onPointerUp={() => commitSliderToHardware(f.index)}
                  onTouchEnd={() => commitSliderToHardware(f.index)}
                  onKeyUp={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
                      commitSliderToHardware(f.index);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-ghost sm mono"
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, targetPct, { isolate })}
                >
                  Set {targetPct}%
                </button>
              </div>

              <div className="finger-btn-grid">
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 0 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 0, { isolate })}
                >
                  Open 0%
                </button>
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 50 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 50, { isolate })}
                >
                  Half 50%
                </button>
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 100 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 100, { isolate })}
                >
                  Close 100%
                </button>
                <button
                  type="button"
                  className="btn-primary sm finger-sweep-btn"
                  disabled={busy}
                  onClick={() =>
                    onTestFinger(f.index, 100, {
                      isolate,
                      autoReturn: true,
                      moveMsOverride: 700,
                      holdMsOverride: 1000,
                    })
                  }
                >
                  <Play size={11} strokeWidth={1.5} />
                  <span>Sweep</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {feedback && (
        <div className="feedback-bar mono" role="status">
          {feedback}
        </div>
      )}
    </section>
  );
}
