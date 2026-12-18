"use client";

import { BookOpen, ExternalLink, Users, Wifi } from "lucide-react";

const REPO_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand";
const README_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand#readme";
const HARDWARE_DOC_URL = "https://github.com/YousefSorour/AI-Bionic-Robotic-Hand/blob/main/docs/HARDWARE_GUIDE.md";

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
                  <td className="mono">SERVOMIN 120..SERVOMAX 600 ticks (Open 180°/170° -&gt; Closed 50°/40°/55°/30°/70°)</td>
                </tr>
                <tr>
                  <td>PWM Controller</td>
                  <td className="mono">PCA9685 16-Channel I2C (0x40, 50 Hz, SDA 19 / SCL 18)</td>
                </tr>
                <tr>
                  <td>Microcontroller</td>
                  <td className="mono">ESP32-D0WD-V3 (Dual-Core 240 MHz, 100 Hz Control Loop)</td>
                </tr>
                <tr>
                  <td>Motion &amp; Safety Bounds</td>
                  <td className="mono">150–5000 ms frame · &gt;=500 ms full sweep · Hardware E-Stop</td>
                </tr>
                <tr>
                  <td>Supported Sign Scope</td>
                  <td className="mono">18 Right-Hand Handshapes · 23 Arabic/English Intents · Voice, Sequence &amp; Camera AI</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="spec-card">
            <h3 className="bento-title">
              <Wifi size={15} strokeWidth={1.5} />
              <span>Portable Wi-Fi Captive Portal</span>
            </h3>
            <p className="sub">
              Deploy the robotic hand on any Wi-Fi network or mobile hotspot without reflashing firmware:
            </p>
            <ol className="setup-list">
              <li>
                Power the ESP32. If no saved Wi-Fi responds within 3 attempts, SoftAP{" "}
                <strong className="cyan-text">BionicHand-Setup</strong> starts automatically.
              </li>
              <li>
                Join <strong>BionicHand-Setup</strong> on your phone and open{" "}
                <code className="mono">http://192.168.4.1/wifi</code>.
              </li>
              <li>
                Select your Wi-Fi network, enter the password, confirm the Vercel cloud URL, and tap{" "}
                <strong>Save &amp; Connect</strong> for automatic redirect back here.
              </li>
              <li>
                Calibrate servo microsecond limits anytime via USB serial (<code className="mono">cal</code> /{" "}
                <code className="mono">pose</code> at 115200 baud).
              </li>
            </ol>
          </div>
        </div>

        {/* About Us, Hardware Connections, Team & Repository */}
        <div className="about-card">
          <div className="bento-head">
            <h3 className="bento-title">
              <Users size={15} strokeWidth={1.5} />
              <span>About Us // Project, Hardware, Connections &amp; Repository</span>
            </h3>
            <span className="mono badge-soft">OPEN HARDWARE &amp; AI</span>
          </div>

          <div className="about-grid">
            <div className="about-block">
              <h4 className="mono">THE PROJECT</h4>
              <p>
                An AI-powered 5-finger bionic robotic hand engineered to translate Arabic (including Egyptian dialect)
                and English phrases into deterministic sign-language handshapes. A three-layer safety pipeline separates
                natural-language intent extraction from calibrated motor actuation across the Next.js WebGL console,
                Supabase Edge KV relay, Telegram bot, and ESP32 controller.
              </p>
            </div>

            <div className="about-block">
              <h4 className="mono">HARDWARE STACK</h4>
              <ul className="about-list">
                <li><strong>Controller:</strong> ESP32-D0WD-V3 / ESP32-C3 running 100 Hz FreeRTOS interpolation.</li>
                <li><strong>PWM Driver:</strong> PCA9685 16-Channel 12-bit I2C servo driver at address <code className="mono">0x40</code> (50 Hz).</li>
                <li><strong>Actuators:</strong> 5x TowerPro MG995R metal-gear servos calibrated from Arduino Uno endpoints (<code className="mono">SERVOMIN 120..SERVOMAX 600</code>: open <code className="mono">180°/170°</code>, closed <code className="mono">50°/70°/30°/55°/40°</code> by CH0..CH4).</li>
                <li><strong>Power Rails:</strong> LM2596 5.0V logic buck for ESP32 + dedicated high-current 5–6V rail for servo bus.</li>
              </ul>
            </div>

            <div className="about-block">
              <h4 className="mono">PINOUT &amp; CONNECTIONS</h4>
              <ul className="about-list">
                <li><strong>I2C Bus:</strong> ESP32 <code className="mono">GPIO 19 (SDA)</code> &amp; <code className="mono">GPIO 18 (SCL)</code> → PCA9685 SDA/SCL, <code className="mono">3.3V</code> logic VCC.</li>
                <li><strong>Servo Channels:</strong> <code className="mono">CH0</code> Thumb · <code className="mono">CH1</code> Little · <code className="mono">CH2</code> Ring · <code className="mono">CH3</code> Middle · <code className="mono">CH4</code> Index.</li>
                <li><strong>Safety &amp; Ground:</strong> Shared common ground across 12V supply, regulators, PCA9685, and ESP32; <code className="mono">GPIO 0</code> BOOT button triggers hardware E-Stop.</li>
              </ul>
            </div>

            <div className="about-block">
              <h4 className="mono">TEAM &amp; SOURCE</h4>
              <p>
                Built and maintained by <strong>Yousef Mohamed Sorour</strong> and <strong>Ali Sakr</strong> — covering
                mechanical assembly, ESP32 embedded firmware, Arabic/English NLP safety pipeline, and the 3D WebGL
                control interface.
              </p>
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
        </div>
      </section>

      <footer className="site-footer">
        <div className="mono">AI BIONIC ROBOTIC HAND · PROTOCOL V1 · PRECISION INTERFACE</div>
        <div className="muted-text">
          All sign-language mappings remain unverified candidates until reviewed by a qualified ESL signer.
        </div>
      </footer>
    </>
  );
}
