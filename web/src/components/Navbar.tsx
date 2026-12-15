"use client";

interface NavbarProps {
  online: boolean;
  latencyMs: number | null;
  deviceState?: "idle" | "executing" | "estop" | "error";
  onResetPose: () => void;
  onEmergencyStop: () => void;
}

export default function Navbar({
  online,
  latencyMs,
  deviceState,
  onResetPose,
  onEmergencyStop,
}: NavbarProps) {
  const isFault = deviceState === "estop" || deviceState === "error";
  const statusLabel = isFault
    ? `${deviceState?.toUpperCase()} • HALTED`
    : online
      ? `ONLINE • ${latencyMs ?? 12}ms`
      : `SIM PREVIEW • ${latencyMs ?? "--"}ms`;

  return (
    <header className="nav-wrap">
      <nav className="nav-inner" aria-label="Primary Navigation">
        <a href="#live-demo" className="brand">
          <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="1.5" y="1.5" width="25" height="25" rx="6" stroke="#548DA8" strokeWidth="1.5" fill="#041A28" />
            <path d="M9 19V11.5M12.5 19V8.5M16 19V9.5M19.5 19V12M7.5 15.5L9.5 13.5" stroke="#8EB2C2" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="14" cy="21.5" r="1.4" fill="#DBD5D5" />
          </svg>
          <span className="brand-text">
            BIONIC<span className="brand-accent">HAND</span>
          </span>
        </a>

        <div className="nav-links">
          <a href="#live-demo">Live Demo</a>
          <a href="#kinematics">Kinematics &amp; Specs</a>
          <a href="#integration">Integration</a>
        </div>

        <div className="nav-actions">
          <span className={`status-pill ${isFault ? "fault" : online ? "live" : "sim"}`}>
            <span className="dot" />
            <span className="mono">{statusLabel}</span>
          </span>
          <button type="button" className="btn-ghost" onClick={onResetPose}>
            Reset Pose
          </button>
          <button type="button" className="btn-estop" onClick={onEmergencyStop}>
            E-STOP
          </button>
        </div>
      </nav>
    </header>
  );
}
