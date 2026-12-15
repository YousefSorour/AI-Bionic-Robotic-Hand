"use client";

export default function SpecsFooter() {
  return (
    <>
      <section id="integration" className="section-block">
        <div className="section-head">
          <span className="section-kicker mono">SPECIFICATIONS &amp; PORTABLE SETUP</span>
          <h2>Hardware Architecture &amp; Captive Portal Provisioning</h2>
        </div>

        <div className="specs-grid">
          <div className="spec-card">
            <h3>System &amp; Firmware Specifications</h3>
            <table className="spec-table">
              <tbody>
                <tr>
                  <td>Actuators</td>
                  <td className="mono">5x MG995R (Thumb, Index, Middle, Ring, Little)</td>
                </tr>
                <tr>
                  <td>Articulation Model</td>
                  <td className="mono">5 Servo DoF · 15 Phalanx Segments (3D)</td>
                </tr>
                <tr>
                  <td>PWM Driver</td>
                  <td className="mono">PCA9685 16-Channel I2C (0x40, 50 Hz)</td>
                </tr>
                <tr>
                  <td>Microcontroller</td>
                  <td className="mono">ESP32-D0WD-V3 / ESP32-C3 (100 Hz FreeRTOS task)</td>
                </tr>
                <tr>
                  <td>Motion Safety Limits</td>
                  <td className="mono">150–5000ms move · &gt;=500ms full sweep · Watchdog</td>
                </tr>
                <tr>
                  <td>Sign Language Scope</td>
                  <td className="mono">Egyptian Sign Language (ESL) Candidates · AR / EN</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="spec-card">
            <h3>Portable Wi-Fi Captive Portal</h3>
            <p className="sub">
              Move the arm to any room or mobile hotspot without reflashing firmware:
            </p>
            <ol className="setup-list">
              <li>
                Power the ESP32. If the saved Wi-Fi is unreachable for 12s (or after serial{" "}
                <code className="mono">wifi portal</code>), it opens SoftAP{" "}
                <strong className="cyan-text">BionicHand-Setup</strong>.
              </li>
              <li>
                Connect your phone to <strong>BionicHand-Setup</strong> and open{" "}
                <code className="mono">http://192.168.4.1/wifi</code>.
              </li>
              <li>
                Scan nearby networks, enter the Wi-Fi password, verify the Vercel Control URL, and tap{" "}
                <strong>Save &amp; Connect</strong>.
              </li>
              <li>
                Before running physical servos, calibrate <code className="mono">open_us</code> /{" "}
                <code className="mono">closed_us</code> via USB serial <code className="mono">cal</code> and set{" "}
                <code className="mono">HAND_CALIBRATED 1</code>.
              </li>
            </ol>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="mono">AI BIONIC ROBOTIC HAND · PROTOCOL v1 · DEEP OCEAN BLUE &amp; MIST</div>
        <div className="muted-text">
          All gesture meanings are unverified candidates until confirmed by a qualified ESL signer.
        </div>
      </footer>
    </>
  );
}
