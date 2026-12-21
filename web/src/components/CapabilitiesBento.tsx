"use client";

import { Activity, Cpu, Terminal } from "lucide-react";
import { FINGER_SPECS, flexionToDegrees } from "@/lib/fingers";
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

const PIPELINE_STEPS = [
  { step: "01", title: "Input Normalization", desc: "Web UI (Local / Vercel), Voice, Camera, or Telegram" },
  { step: "02", title: "Arabic & English Parser", desc: "Rule + LLM parsing (0/50/100%) + safety guard" },
  { step: "03", title: "Kinematic Limiter", desc: "150–5000ms bounds, >=500ms sweep, 5 DoF check" },
  { step: "04", title: "100 Hz Actuation", desc: "Smoothstep interpolation -> PCA9685 -> MG995 Copper" },
];

const STACK_BADGES = [
  "ESP32-D0WD-V3",
  "PCA9685 16-CH I2C",
  "5x MG995 Copper",
  "Open SoftAP Portal",
  "Next.js App Router",
  "Three.js / R3F",
  "Supabase Edge KV",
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
    <section className="section-block">
      <div className="bento-grid">
        {/* Card 1: Joint Telemetry & Custom Pose */}
        <article className="bento-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Activity size={15} strokeWidth={1.5} />
              <span>Joint Telemetry</span>
            </h3>
            <span className="mono badge-soft">
              {online && health?.state === "executing" ? "LIVE HARDWARE" : "60 FPS 3D"}
            </span>
          </div>

          <div className="telemetry-list">
            {FINGER_SPECS.map((f) => {
              const pct = Math.round(activePose[f.index] ?? 0);
              const deg = flexionToDegrees(pct, f.index);
              return (
                <div key={f.key} className="telemetry-item">
                  <div className="telemetry-label">
                    <span>{f.name}</span>
                    <span className="mono muted-text">{f.channel}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPose[f.index] ?? 0}
                    aria-label={`${f.name} flexion percentage`}
                    onChange={(e) => {
                      const next = [...sliderPose];
                      next[f.index] = Number(e.target.value);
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
              0% Open (180°/170°)
            </button>
            <button type="button" className="btn-ghost sm" onClick={() => onSendPose([50, 50, 50, 50, 50])}>
              50% Half
            </button>
            <button type="button" className="btn-ghost sm" onClick={() => onSendPose([100, 100, 100, 100, 100])}>
              100% Fist (30°–70°)
            </button>
          </div>

          <div className="timing-row">
            <label className="mono">
              MOVE (MS)
              <input
                type="number"
                min={150}
                max={5000}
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
            <h3 className="bento-title">
              <Terminal size={15} strokeWidth={1.5} />
              <span>Actuation Pipeline</span>
            </h3>
            <span className="mono badge-soft">3 SAFETY GATES</span>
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

          <div className="log-head mono">EXECUTION STREAM</div>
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

        {/* Card 3: Hardware & Cloud Sync Status */}
        <article className="bento-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Cpu size={15} strokeWidth={1.5} />
              <span>Hardware &amp; Cloud Sync</span>
            </h3>
            <span className="mono badge-soft">{storage.toUpperCase()}</span>
          </div>

          <p className="sub">
            Dual-path architecture: local LAN HTTP (<code className="mono">http://bionic-hand.local</code>) or outbound
            HTTPS polling via Wi-Fi or mobile hotspot.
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
