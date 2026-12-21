"use client";

import { BookOpen, ExternalLink, Users, Wifi } from "lucide-react";

const REPO_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand";
const README_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand#readme";
const HARDWARE_DOC_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand/blob/main/docs/HARDWARE_GUIDE.md";

const TEAM_MEMBERS = [
  { idx: "01", name: "Shadw Farid Mohamed" },
  { idx: "02", name: "Zainab Emad Ali" },
  { idx: "03", name: "Mohamed Sabri Mohamed" },
  { idx: "04", name: "Ali Ebrahim Monir" },
  { idx: "05", name: "Ahmed Mohamed Ahmed Ali" },
  { idx: "06", name: "Ahmed Amin Hassan" },
  { idx: "07", name: "Adham Elsayed Mohamed" },
  { idx: "08", name: "Islam Elsayed Abuarab" },
  { idx: "09", name: "Yousef Mohammed Sorour" },
  { idx: "10", name: "Omar Ahmed Elsherbiny" },
] as const;

const PROJECT_OBJECTIVES = [
  "Design and implement a five-finger robotic right hand (InMoov 5-DoF platform).",
  "Enable gesture control through text and voice commands.",
  "Implement real-time hand tracking using MediaPipe computer vision.",
  "Translate recognized commands into deterministic robotic hand movements.",
  "Provide an interactive web interface with real-time 3D hand visualization.",
  "Support bilingual Arabic and English user inputs.",
  "Ensure safe and controlled actuation with hardware bounds and E-Stop.",
] as const;

const BOM_PARTS = [
  { item: "MG995 Servo Motor (Tower Pro, 180°, Full Metal Gear)", qty: 3 },
  { item: "MG995 Servo Motor (180°, 10KG, Full Metal Copper)", qty: 2 },
  { item: "SG90 Micro Servo Motor (180°)", qty: 3 },
  { item: "ESP32 Dev Board (WiFi & BT, 30-Pin, CP2102, Type-C USB)", qty: 1 },
  { item: "PCA9685 16-Channel Servo Driver", qty: 1 },
  { item: "Jumper Wires (20 cm, Male-to-Male & Male-to-Female)", qty: 20 },
  { item: "LM2596S DC-DC 3A Step-Down Buck Converter", qty: 1 },
  { item: "Rechargeable Battery Pack (12V, 3S1P, 1800mAh Li-ion)", qty: 1 },
  { item: "Female DC Power Socket Jack (Prewired)", qty: 1 },
] as const;

export default function SpecsFooter() {
  return (
    <>
      <section id="specifications" className="section-block">
        <div className="section-head">
          <span className="section-kicker mono">SPECIFICATIONS // HARDWARE &amp; PROVISIONING</span>
          <h2>Technical Specification &amp; Portable Setup</h2>
        </div>

        <div className="specs-grid">
          <div className="spec-card">
            <h3>Hardware &amp; Firmware Specifications</h3>
            <table className="spec-table">
              <tbody>
                <tr>
                  <td>Degrees of Freedom</td>
                  <td className="mono">5 Servo DoF · 15 Articulated Phalanges (3D)</td>
                </tr>
                <tr>
                  <td>Actuators &amp; Channels</td>
                  <td className="mono">5x MG995R (CH0:Thumb, CH1:Little, CH2:Ring, CH3:Middle, CH4:Index)</td>
                </tr>
                <tr>
                  <td>Servo Stroke</td>
                  <td className="mono">SERVOMIN 120..SERVOMAX 600 ticks (0%:180°/170° · 50%:Mid · 100%:30°–70°)</td>
                </tr>
                <tr>
                  <td>PWM Controller</td>
                  <td className="mono">PCA9685 16-Channel I2C (0x40, 50 Hz, SDA 19 / SCL 18)</td>
                </tr>
                <tr>
                  <td>Microcontroller</td>
                  <td className="mono">ESP32 30-Pin DevKit (CP2102 USB, 240 MHz, 100 Hz Loop)</td>
                </tr>
                <tr>
                  <td>Power &amp; Supply</td>
                  <td className="mono">12V 3S1P 1800mAh Li-ion → LM2596S Buck + Common Ground</td>
                </tr>
                <tr>
                  <td>Vision &amp; AI Scope</td>
                  <td className="mono">MediaPipe GestureRecognizer (3D + 1.5s Hold) · 18 Signs · 23 AR/EN Intents</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="spec-card">
            <h3 className="bento-title">
              <Wifi size={15} strokeWidth={1.5} />
              <span>Portable Open Wi-Fi Captive Portal</span>
            </h3>
            <p className="sub">
              No hardcoded Wi-Fi required — deploy anywhere on Wi-Fi or mobile hotspot:
            </p>
            <ol className="setup-list">
              <li>
                Power the ESP32. With no stored network (or after 3 failed retries / 3s{" "}
                <code className="mono">BOOT</code> hold), open SoftAP{" "}
                <strong className="cyan-text">BionicHand-Setup</strong> starts automatically without a password.
              </li>
              <li>
                Join <strong>BionicHand-Setup</strong> on your phone and open{" "}
                <code className="mono">http://192.168.4.1/wifi</code>.
              </li>
              <li>
                Scan &amp; pick your Wi-Fi network, enter its password, and tap <strong>Save &amp; Connect</strong>.
                The hotspot closes automatically and redirects straight to the console.
              </li>
              <li>
                Tune endpoints via USB serial (<code className="mono">cal</code> /{" "}
                <code className="mono">pose</code> / <code className="mono">pct</code> at 115200 baud).
              </li>
            </ol>
          </div>
        </div>

        {/* Team Report Aligned Project Overview, Objectives, BOM & 10-Member Team */}
        <div className="about-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Users size={15} strokeWidth={1.5} />
              <span>Project Report // Overview, Objectives, Operation, BOM &amp; Team</span>
            </h3>
            <span className="mono badge-soft">33 HARDWARE COMPONENTS · 10 MEMBERS</span>
          </div>

          <div className="about-grid">
            <div className="about-block">
              <h4 className="mono">1.1 PROBLEM &amp; INTRODUCTION</h4>
              <p>
                An intelligent 5-finger bionic right-hand system bridging artificial intelligence, computer vision, and
                embedded robotics to simulate human hand gestures from bilingual Arabic/English text, voice commands,
                and real-time camera tracking. Commands map to deterministic finger positions executed safely via ESP32
                and PCA9685 PWM control.
              </p>
              <h4 className="mono" style={{ marginTop: 8 }}>1.4 SYSTEM OPERATION PIPELINE</h4>
              <p className="mono" style={{ fontSize: 11 }}>
                Text / Voice / Camera → Gesture Identified → Finger Positions → ESP32 → PCA9685 Driver → Servo Motors
              </p>
            </div>

            <div className="about-block">
              <h4 className="mono">1.2 PROJECT OBJECTIVES</h4>
              <ul className="about-list">
                {PROJECT_OBJECTIVES.map((obj) => (
                  <li key={obj}>{obj}</li>
                ))}
              </ul>
            </div>

            <div className="about-block">
              <h4 className="mono">BILL OF MATERIALS (33 PIECES TOTAL)</h4>
              <ul className="about-list">
                {BOM_PARTS.map((p) => (
                  <li key={p.item}>
                    <strong>{p.qty}×</strong> {p.item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="about-block">
              <h4 className="mono">PINOUT &amp; REPOSITORY</h4>
              <ul className="about-list">
                <li>
                  <strong>I2C Bus:</strong> ESP32 <code className="mono">GPIO 19 (SDA)</code> &amp;{" "}
                  <code className="mono">GPIO 18 (SCL)</code> → PCA9685 (<code className="mono">0x40</code>,{" "}
                  <code className="mono">3.3V</code> VCC).
                </li>
                <li>
                  <strong>Finger Order:</strong> <code className="mono">CH0</code> Thumb ·{" "}
                  <code className="mono">CH4</code> Index · <code className="mono">CH3</code> Middle ·{" "}
                  <code className="mono">CH2</code> Ring · <code className="mono">CH1</code> Little.
                </li>
                <li>
                  <strong>Technologies:</strong> Next.js, React Three Fiber, MediaPipe, Python FastAPI, ESP32, PCA9685.
                </li>
              </ul>
              <div className="about-links">
                <a className="about-link" href={REPO_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} strokeWidth={1.5} />
                  <span>GitHub Repository</span>
                </a>
                <a className="about-link" href={README_URL} target="_blank" rel="noopener noreferrer">
                  <BookOpen size={13} strokeWidth={1.5} />
                  <span>Project README</span>
                </a>
                <a className="about-link" href={HARDWARE_DOC_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} strokeWidth={1.5} />
                  <span>Hardware Guide</span>
                </a>
              </div>
            </div>
          </div>

          <div className="about-block">
            <h4 className="mono">TEAM MEMBERS (10 ENGINEERS)</h4>
            <div className="team-grid">
              {TEAM_MEMBERS.map((m) => (
                <div key={m.idx} className="team-member">
                  <span className="team-idx mono">{m.idx}</span>
                  <span>{m.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="mono">AI-POWERED BIONIC ROBOTIC HAND · 5-DOF RIGHT HAND · PROTOCOL V1</div>
        <div className="muted-text">
          All sign-language mappings remain unverified candidates until reviewed by a qualified ESL signer.
        </div>
      </footer>
    </>
  );
}
