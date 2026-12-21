"use client";

import { useState } from "react";
import { Play, SlidersHorizontal } from "lucide-react";
import { FINGER_SPECS, flexionToDegrees } from "@/lib/fingers";

interface FingerTesterProps {
  activePose: number[];
  sliderPose: number[];
  busy: boolean;
  online: boolean;
  feedback: string;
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
  busy,
  online,
  feedback,
  onSliderChange,
  onSendPose,
  onTestFinger,
}: FingerTesterProps) {
  const [isolate, setIsolate] = useState(true);

  return (
    <section id="telemetry" className="section-block">
      <div className="finger-test-head">
        <div className="section-head">
          <span className="section-kicker mono">
            <SlidersHorizontal size={12} strokeWidth={1.5} />
            <span>TELEMETRY // INDIVIDUAL CHANNEL TESTBENCH</span>
          </span>
          <h2>Per-Finger Actuation &amp; Joint Angles</h2>
          <p className="sub">
            Right-hand anatomical order (Thumb → Index → Middle → Ring → Little) mapped to physical PCA9685 channels
            (CH0 · CH4 · CH3 · CH2 · CH1) with calibrated endpoints.
          </p>
        </div>

        <div className="finger-test-toolbar">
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

      <div className="finger-test-grid">
        {FINGER_SPECS.map((f) => {
          const livePct = Math.round(activePose[f.index] ?? 0);
          const liveDeg = flexionToDegrees(livePct, f.index);
          const targetPct = Math.round(sliderPose[f.index] ?? 0);
          const targetDeg = flexionToDegrees(targetPct, f.index);
          const midDeg = flexionToDegrees(50, f.index);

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
                  <span className="finger-deg">{liveDeg}°</span>
                  <span className="muted-text">{livePct}% FLEX</span>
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
                  aria-label={`${f.name} target angle slider`}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const next = isolate ? [0, 0, 0, 0, 0] : [...sliderPose];
                    next[f.index] = nextVal;
                    onSliderChange(next);
                  }}
                />
                <button
                  type="button"
                  className="btn-ghost sm mono"
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, targetPct, { isolate })}
                >
                  Set {targetDeg}°
                </button>
              </div>

              <div className="finger-btn-grid">
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 0 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 0, { isolate })}
                >
                  Open {f.openAngle}°
                </button>
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 50 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 50, { isolate })}
                >
                  Half {midDeg}°
                </button>
                <button
                  type="button"
                  className={`btn-chip finger-action-btn ${livePct === 100 ? "active" : ""}`}
                  disabled={busy}
                  onClick={() => onTestFinger(f.index, 100, { isolate })}
                >
                  Close {f.closedAngle}°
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
