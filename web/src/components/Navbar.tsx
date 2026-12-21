"use client";

import { Moon, OctagonAlert, RotateCcw, Sun } from "lucide-react";

interface NavbarProps {
  online: boolean;
  latencyMs: number | null;
  deviceState?: "idle" | "executing" | "estop" | "error";
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onResetPose: () => void;
  onEmergencyStop: () => void;
}

export default function Navbar({
  online,
  latencyMs,
  deviceState,
  theme,
  onToggleTheme,
  onResetPose,
  onEmergencyStop,
}: NavbarProps) {
  const isFault = online && (deviceState === "estop" || deviceState === "error");
  const statusLabel = isFault
    ? `ESP ${deviceState?.toUpperCase()} • HALTED`
    : online
      ? "ESP CONNECTED"
      : "ESP OFFLINE";

  return (
    <header className="nav-wrap">
      <nav className="nav-inner" aria-label="Primary Navigation">
        <a href="#viewport" className="brand mono">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="22" height="22" rx="3" stroke="currentColor" strokeWidth="1.5" />
            <path d="M7.5 16.5V9.5M10.5 16.5V6.5M13.5 16.5V7.5M16.5 16.5V10M6 13L7.5 11.5" stroke="var(--cyan)" strokeWidth="1.5" strokeLinecap="square" />
            <rect x="10" y="18.2" width="4" height="1.5" fill="currentColor" />
          </svg>
          <span>BIONIC HAND // V1</span>
        </a>

        <div className="nav-links mono">
          <a href="#viewport">Viewport</a>
          <a href="#telemetry">Telemetry</a>
          <a href="#specifications">Specifications</a>
        </div>

        <div className="nav-actions">
          <span
            className={`status-pill mono ${isFault ? "fault" : online ? "live" : "offline"}`}
            title={online ? "ESP32 hardware connected" : "ESP32 hardware disconnected"}
          >
            <span className="dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
          <button
            type="button"
            className="btn-ghost"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          >
            {theme === "light" ? <Moon size={13} strokeWidth={1.5} /> : <Sun size={13} strokeWidth={1.5} />}
            <span>{theme === "light" ? "Dark" : "Light"}</span>
          </button>
          <button type="button" className="btn-ghost" onClick={onResetPose}>
            <RotateCcw size={13} strokeWidth={1.5} />
            <span>Reset Pose</span>
          </button>
          <button type="button" className="btn-estop" onClick={onEmergencyStop}>
            <OctagonAlert size={13} strokeWidth={1.5} />
            <span>E-Stop</span>
          </button>
        </div>
      </nav>
    </header>
  );
}
