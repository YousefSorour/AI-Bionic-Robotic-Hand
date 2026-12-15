"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import CapabilitiesBento from "@/components/CapabilitiesBento";
import Navbar from "@/components/Navbar";
import SignMeaningBox from "@/components/SignMeaningBox";
import SpecsFooter from "@/components/SpecsFooter";
import { useHandConsole } from "@/hooks/useHandConsole";

const RoboticArmViewer = dynamic(() => import("@/components/RoboticArmViewer"), {
  ssr: false,
  loading: () => (
    <div className="viewer-canvas-wrap" style={{ display: "grid", placeItems: "center", color: "#8EB2C2" }}>
      <span className="mono" style={{ fontSize: 13 }}>INITIALIZING 3D KINEMATIC VIEWPORT...</span>
    </div>
  ),
});

export default function HomePage() {
  const consoleState = useHandConsole();
  const [passInput, setPassInput] = useState("");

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

  return (
    <>
      <Navbar
        online={online}
        latencyMs={consoleState.latencyMs}
        deviceState={health?.state}
        onResetPose={consoleState.resetDevice}
        onEmergencyStop={consoleState.emergencyStop}
      />

      <main className="page-shell">
        {/* Hero & Interactive 3D Viewport */}
        <section id="live-demo" className="hero-section">
          <div className="hero-header">
            <span className="hero-eyebrow mono">ESP32 + PCA9685 · REAL-TIME SIGN ACTUATION</span>
            <h1>Precision Bionic Hand for Sign-Language Translation</h1>
            <p>
              Interpret Arabic and English phrases into deterministic, speed-checked 5-finger gestures — synced
              over cloud relay or simulated live in WebGL.
            </p>
            <div className="micro-stats mono">
              <span className="micro-stat">5 Servo DoF · 15 Joint Segments</span>
              <span className="micro-stat">100 Hz ESP32 Control Loop</span>
              <span className="micro-stat">Real-Time Sign Actuation</span>
            </div>
          </div>

          {health && !health.calibrated && (
            <div className="warn-banner">
              <strong>HAND_CALIBRATED=0:</strong> ESP32 is online with placeholder pulse limits. Calibrate all 5
              servos via serial (<code className="mono">cal</code>) before enabling physical hardware actuation.
            </div>
          )}

          <div className="hero-split">
            <div className="viewer-card">
              <div className="viewer-overlay-top mono">
                <span className="viewer-chip">
                  {online ? "LIVE HARDWARE SYNC" : "INTERACTIVE 3D SIMULATION"} · DRAG TO ORBIT · SCROLL TO ZOOM
                </span>
                <span className="viewer-chip cyan-text">
                  {consoleState.activeGestureId}
                </span>
              </div>
              <RoboticArmViewer
                pose={consoleState.activePose}
                deviceState={health?.state}
                online={online}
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
              feedback={consoleState.feedback}
              busy={consoleState.busy}
              onSendMessage={consoleState.sendMessage}
              onRunGesture={consoleState.runGesture}
            />
          </div>
        </section>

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
    </>
  );
}
