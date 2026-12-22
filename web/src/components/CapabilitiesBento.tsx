"use client";

import { Cable, Cpu, Terminal } from "lucide-react";
import { FINGER_SPECS } from "@/lib/fingers";
import type { ActivityEvent, DeviceHealth } from "@/lib/types";

interface CapabilitiesBentoProps {
  events: ActivityEvent[];
  health: DeviceHealth | null;
  storage: string;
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

export default function CapabilitiesBento({ events, health, storage }: CapabilitiesBentoProps) {
  return (
    <section className="section-block">
      <div className="bento-grid">
        {/* Card 1: Hardware Pinout & Channel Map */}
        <article className="bento-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Cable size={15} strokeWidth={1.5} />
              <span>Hardware Pinout &amp; Bus Map</span>
            </h3>
            <span className="mono badge-soft">SDA 21 / SCL 22</span>
          </div>

          <p className="sub">
            ESP32-WROOM-32 wired over I2C (<code className="mono">0x40</code>, 50 Hz) to PCA9685 with isolated
            servo motor power and common ground.
          </p>

          <div className="hw-health-panel mono">
            <div>
              <span>I2C SDA / SCL</span>
              <strong>GPIO 21 / GPIO 22</strong>
            </div>
            <div>
              <span>LOGIC POWER</span>
              <strong>3V3 → VCC · GND</strong>
            </div>
            <div>
              <span>SERVO RAIL</span>
              <strong>5V–6V → V+ TERMINAL</strong>
            </div>
            <div>
              <span>HW E-STOP</span>
              <strong>GPIO 0 (BOOT)</strong>
            </div>
          </div>

          <div className="log-head mono">RIGHT-HAND PCA9685 CHANNELS</div>
          <div className="sdk-badges">
            {FINGER_SPECS.map((f) => (
              <span key={f.key} className="sdk-badge mono">
                {f.channel}: {f.name} ({f.openAngle}°→{f.closedAngle}°)
              </span>
            ))}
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
