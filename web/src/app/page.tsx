"use client";

import dynamic from "next/dynamic";
import { type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";
import CameraSignTracker from "@/components/CameraSignTracker";
import CapabilitiesBento from "@/components/CapabilitiesBento";
import FingerTester from "@/components/FingerTester";
import Navbar from "@/components/Navbar";
import SignMeaningBox from "@/components/SignMeaningBox";
import SpecsFooter from "@/components/SpecsFooter";
import { useHandConsole } from "@/hooks/useHandConsole";

const RoboticArmCanvas = dynamic(() => import("@/components/RoboticArmCanvas"), {
  ssr: false,
  loading: () => (
    <div className="viewer-frame" style={{ display: "grid", placeItems: "center", color: "#71717A" }}>
      <span className="mono" style={{ fontSize: 12 }}>INITIALIZING VIEWPORT // 3D KINEMATICS...</span>
    </div>
  ),
});

export default function HomePage() {
  const consoleState = useHandConsole();
  const [passInput, setPassInput] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const blueprintRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const el = blueprintRef.current;
    if (!el) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const z = parseFloat(getComputedStyle(document.documentElement).zoom || "1") || 1;
      const x = (clientX - rect.left) / z;
      const y = (clientY - rect.top) / z;
      el.style.setProperty("--mouse-x", `${x.toFixed(1)}px`);
      el.style.setProperty("--mouse-y", `${y.toFixed(1)}px`);
    });
  }, []);

  const handleMouseLeave = useCallback(() => {
    const el = blueprintRef.current;
    if (!el) return;
    el.style.setProperty("--mouse-x", "-999px");
    el.style.setProperty("--mouse-y", "-999px");
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === "light" ? "dark" : "light"));

  if (consoleState.needsPasscode) {
    return (
      <main className="page-shell">
        <div className="unlock-card">
          <h2 style={{ margin: 0 }}>Enter Control Passcode</h2>
          <p className="sub">This deployment is protected by CONTROL_PASSCODE.</p>
          <form
            style={{ display: "flex", gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              consoleState.unlockWithPasscode(passInput);
            }}
          >
            <input
              type="password"
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              placeholder="Passcode"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn-primary">
              Unlock
            </button>
          </form>
        </div>
      </main>
    );
  }

  const online = Boolean(consoleState.status?.online);
  const health = consoleState.health;
  const isFault = online && (health?.state === "estop" || health?.state === "error");
  const isExecuting = Boolean(
    consoleState.busy ||
      health?.state === "executing" ||
      consoleState.activePose.some((v) => v > 1)
  );
  const espCellClass = isFault ? "fault" : online ? "connected" : "disconnected";
  const storageLabel = (consoleState.status?.storage ?? "memory").toUpperCase();
  const queueLength = consoleState.status?.queue_length ?? 0;

  return (
    <div
      ref={blueprintRef}
      className="blueprint-root"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div className="blueprint-spotlight" aria-hidden="true" />

      <Navbar
        online={online}
        latencyMs={consoleState.latencyMs}
        deviceState={health?.state}
        theme={theme}
        onToggleTheme={toggleTheme}
        onResetPose={consoleState.resetDevice}
        onEmergencyStop={consoleState.emergencyStop}
      />

      <main className="page-shell">
        {/* Section 2: Uncluttered Hero — ESP Link Cell, Header, 3D Viewport & Sign Meaning Box */}
        <section id="viewport" className="hero-section">
          <div className="esp-cell-wrap">
            <span className="cad-crosshair tl" aria-hidden="true">+</span>
            <span className="cad-crosshair tr" aria-hidden="true">+</span>
            <div className={`esp-status-cell ${espCellClass}`} role="status" aria-live="polite">
              <div className="esp-cell-primary mono">
                <span className="esp-cell-dot" />
                {online ? <Wifi size={14} strokeWidth={1.6} /> : <WifiOff size={14} strokeWidth={1.6} />}
                <span>{online ? "ESP32 ARM // CONNECTED" : "ESP32 ARM // NOT CONNECTED"}</span>
                <span className="esp-cell-sub">
                  {online ? "Live hardware actuation active" : "Offline · 3D web preview active"}
                </span>
              </div>
              <div className="esp-cell-metrics mono">
                <span className="esp-cell-kv">
                  <span>LINK</span>
                  <strong>{online ? `${consoleState.latencyMs ?? 12}MS` : "OFFLINE"}</strong>
                </span>
                <span className="esp-cell-kv">
                  <span>STATE</span>
                  <strong>{online ? (health?.state?.toUpperCase() ?? "IDLE") : "STANDBY"}</strong>
                </span>
                <span className="esp-cell-kv">
                  <span>KV</span>
                  <strong>{storageLabel}</strong>
                </span>
                <span className="esp-cell-kv">
                  <span>QUEUE</span>
                  <strong>{queueLength} CMD</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="hero-header">
            <h1>5-DoF Bionic Sign Actuation Console</h1>
            <p>
              Real-time Arabic and English phrase translation mapped to deterministic servo kinematics.
            </p>
          </div>

          {health && !health.calibrated && (
            <div className="warn-banner">
              <strong>HAND_CALIBRATED=0:</strong> Calibrate all 5 servos via serial (<code className="mono">cal</code>) before physical hardware actuation.
            </div>
          )}

          {online && health?.state === "error" && (
            <div className="warn-banner" role="alert">
              <strong>ESP32 ERROR ({health.last_error ?? "fault"}):</strong>{" "}
              {health.last_error === "driver_not_found"
                ? "PCA9685 not detected at 0x40. Check GPIO 21 (SDA), GPIO 22 (SCL), 3.3V VCC, and GND wiring, then click Reset."
                : "Hardware fault latched on ESP32. Inspect wiring/power and click Reset."}
            </div>
          )}

          {online && health?.state === "estop" && (
            <div className="warn-banner" role="alert">
              <strong>EMERGENCY STOP ACTIVE:</strong> Servos are de-energised. Click Reset to resume actuation.
            </div>
          )}

          <div className="hero-split-grid">
            <div className="viewer-card">
              <span className="cad-crosshair tl" aria-hidden="true">+</span>
              <span className="cad-crosshair tr" aria-hidden="true">+</span>
              <RoboticArmCanvas
                pose={consoleState.activePose}
                deviceState={health?.state}
                online={online}
                activeGestureId={consoleState.activeGestureId}
                theme={theme}
              />
            </div>

            <SignMeaningBox
              currentSignMeaning={consoleState.currentSignMeaning}
              currentGloss={consoleState.currentGloss}
              activeGestureId={consoleState.activeGestureId}
              confidence={consoleState.confidence}
              methodLabel={consoleState.methodLabel}
              activePose={consoleState.activePose}
              gestures={consoleState.status?.gestures ?? []}
              llmConfigured={Boolean(consoleState.status?.llm_configured)}
              llmProvider={consoleState.status?.llm_provider ?? null}
              catalogStats={consoleState.status?.catalog_stats}
              feedback={consoleState.feedback}
              busy={consoleState.busy}
              isExecuting={isExecuting}
              translation={consoleState.translation}
              translating={consoleState.translating}
              onSendMessage={consoleState.sendMessage}
              onTranslateSentence={consoleState.translateSentence}
              onRunGesture={consoleState.runGesture}
              onRunSequence={consoleState.sendSequence}
            />
          </div>
        </section>

        {/* Section 3: Vision Camera Tracking, Per-Finger Testbench & Telemetry Bento */}
        <CameraSignTracker
          gestures={consoleState.status?.gestures ?? []}
          online={online}
          onCameraPose={consoleState.applyCameraPose}
        />

        <FingerTester
          activePose={consoleState.activePose}
          sliderPose={consoleState.sliderPose}
          busy={consoleState.busy}
          online={online}
          feedback={consoleState.feedback}
          onSliderChange={consoleState.updateSliderLocal}
          onSendPose={consoleState.sendPose}
          onTestFinger={consoleState.testSingleFinger}
        />

        <CapabilitiesBento
          activePose={consoleState.activePose}
          sliderPose={consoleState.sliderPose}
          moveMs={consoleState.moveMs}
          holdMs={consoleState.holdMs}
          onMoveMsChange={consoleState.setMoveMs}
          onHoldMsChange={consoleState.setHoldMs}
          onSliderChange={consoleState.updateSliderLocal}
          onSendPose={consoleState.sendPose}
          events={consoleState.status?.events ?? []}
          health={health}
          online={online}
          storage={consoleState.status?.storage ?? "memory"}
          busy={consoleState.busy}
        />

        <SpecsFooter />
      </main>
    </div>
  );
}
