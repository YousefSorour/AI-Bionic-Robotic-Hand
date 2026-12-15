"use client";

import type { ActivityEvent, DeviceHealth } from "@/lib/types";

interface CapabilitiesBentoProps {
  activePose: number[];
  sliderPose: number[];
  moveMs: number;
  holdMs: number;
  onMoveMsChange: (v: number) => void;
  onHoldMsChange: (v: number) => void;
  onSliderChange: (nextPose: number[]) => void;
  onSendPose: (overridePose?: number[]) => void;
  events: ActivityEvent[];
  health: DeviceHealth | null;
  online: boolean;
  storage: string;
  busy: boolean;
}

const FINGERS = [
  { name: "Thumb", ch: "CH0" },
  { name: "Index", ch: "CH1" },
  { name: "Middle", ch: "CH2" },
  { name: "Ring", ch: "CH3" },
  { name: "Little", ch: "CH4" },
];

const PIPELINE_STEPS = [
  { step: "01", title: "Text & Portal Input", desc: "Vercel UI, Telegram Bot, or Captive Portal" },
  { step: "02", title: "Arabic Normalizer & AI", desc: "Whole-token rules + negation/question guard" },
  { step: "03", title: "Safety Validator", desc: "150–5000ms bounds, >=500ms full sweep, 5 DoF" },
  { step: "04", title: "ESP32 100 Hz Loop", desc: "Smoothstep easing -> PCA9685 -> MG995R" },
];

const STACK_BADGES = [
  "ESP32-D0WD-V3 / C3",
  "PCA9685 16-Ch I2C",
  "5x MG995R Servos",
  "SoftAP Captive Portal",
  "Next.js App Router",
  "React Three Fiber",
  "Upstash Redis Sync",
  "FastAPI + Telegram v22",
];

export default function CapabilitiesBento({
  activePose,
  sliderPose,
  moveMs,
  holdMs,
  onMoveMsChange,
  onHoldMsChange,
  onSliderChange,
  onSendPose,
  events,
  health,
  online,
  storage,
  busy,
}: CapabilitiesBentoProps) {
  return (
    <section id="kinematics" className="section-block">
      <div className="section-head">
        <span className="section-kicker mono">CAPABILITIES &amp; TELEMETRY</span>
        <h2>Closed-Loop Kinematics &amp; Deterministic Safety</h2>
        <p className="sub">
          Every finger maps linearly from 0% (open, 0°) to 100% (flexed, 180°) through calibrated pulse bounds.
        </p>
      </div>

      <div className="bento-grid">
        {/* Card 1: Kinematics & Joint Telemetry */}
        <article className="bento-card">
          <div className="bento-head">
            <h3>Kinematics &amp; Joint Telemetry</h3>
            <span className="mono badge-soft">
              {online && health?.state === "executing" ? "LIVE HARDWARE" : "60 FPS 3D"}
            </span>
          </div>

          <div className="telemetry-list">
            {FINGERS.map((f, idx) => {
              const pct = Math.round(activePose[idx] ?? 0);
              const deg = Math.round((pct / 100) * 180);
              return (
                <div key={f.name} className="telemetry-item">
                  <div className="telemetry-label">
                    <span>{f.name}</span>
                    <span className="mono muted-text">{f.ch}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPose[idx] ?? 0}
                    aria-label={`${f.name} flexion percentage`}
                    onChange={(e) => {
                      const next = [...sliderPose];
                      next[idx] = Number(e.target.value);
                      onSliderChange(next);
                    }}
                  />
                  <div className="telemetry-val mono">
                    <span>{pct}%</span>
                    <span className="muted-text">{deg}°</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="preset-quick-row">
            <button type="button" className="btn-ghost sm" onClick={() => onSendPose([0, 0, 0, 0, 0])}>
              0% Open (0°)
            </button>
            <button type="button" className="btn-ghost sm" onClick={() => onSendPose([50, 50, 50, 50, 50])}>
              50% Half (90°)
            </button>
            <button type="button" className="btn-ghost sm" onClick={() => onSendPose([100, 100, 100, 100, 100])}>
              100% Fist (180°)
            </button>
          </div>

          <div className="timing-row">
            <label className="mono">
              MOVE (ms)
              <input
                type="number"
                min={150}
                max={5000}
                value={moveMs}
                onChange={(e) => onMoveMsChange(Number(e.target.value))}
              />
            </label>
            <label className="mono">
              HOLD (ms)
              <input
                type="number"
                min={0}
                max={5000}
                value={holdMs}
                onChange={(e) => onHoldMsChange(Number(e.target.value))}
              />
            </label>
            <button type="button" className="btn-primary" disabled={busy} onClick={() => onSendPose()}>
              Actuate Pose
            </button>
          </div>
        </article>

        {/* Card 2: Sign-to-Motion Pipeline & Live Log */}
        <article className="bento-card">
          <div className="bento-head">
            <h3>Sign-to-Motion Pipeline</h3>
            <span className="mono badge-soft">3 TRUST LAYERS</span>
          </div>

          <div className="pipeline-steps">
            {PIPELINE_STEPS.map((s) => (
              <div key={s.step} className="pipe-row">
                <span className="pipe-num mono">{s.step}</span>
                <div>
                  <div className="pipe-title">{s.title}</div>
                  <div className="pipe-desc">{s.desc}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="log-head mono">RECENT EXECUTION LOG</div>
          <ul className="activity-log mono">
            {events.length === 0 ? (
              <li>Awaiting commands or ESP32 sync...</li>
            ) : (
              events.map((ev, i) => (
                <li key={`${ev.ts}-${i}`}>
                  <span className="log-time">{new Date(ev.ts).toLocaleTimeString()}</span>
                  <span className="log-kind">[{ev.kind}]</span>
                  <span>{ev.summary}</span>
                </li>
              ))
            )}
          </ul>
        </article>

        {/* Card 3: Hardware & SDK Compatibility */}
        <article className="bento-card">
          <div className="bento-head">
            <h3>Hardware &amp; Cloud Sync</h3>
            <span className="mono badge-soft">{storage.toUpperCase()}</span>
          </div>

          <p className="sub">
            Dual-path architecture: local LAN HTTP (`http://bionic-hand.local`) or outbound TLS polling to Vercel
            from anywhere over mobile hotspot or Wi-Fi.
          </p>

          <div className="sdk-badges">
            {STACK_BADGES.map((b) => (
              <span key={b} className="sdk-badge mono">
                {b}
              </span>
            ))}
          </div>

          <div className="hw-health-panel mono">
            <div>
              <span>CALIBRATED</span>
              <strong className={health?.calibrated ? "emerald-text" : "amber-text"}>
                {health ? (health.calibrated ? "YES (ACTIVE)" : "NO (HAND_CALIBRATED=0)") : "UNKNOWN"}
              </strong>
            </div>
            <div>
              <span>PCA9685 DRIVER</span>
              <strong className={health?.driver_ok ? "emerald-text" : "amber-text"}>
                {health ? (health.driver_ok ? "READY (0x40)" : "NOT DETECTED") : "WAITING"}
              </strong>
            </div>
            <div>
              <span>WIFI RSSI</span>
              <strong>{health?.wifi_rssi != null ? `${health.wifi_rssi} dBm` : "--"}</strong>
            </div>
            <div>
              <span>FIRMWARE</span>
              <strong>{health?.firmware ? `v${health.firmware}` : "v0.2.0"}</strong>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
