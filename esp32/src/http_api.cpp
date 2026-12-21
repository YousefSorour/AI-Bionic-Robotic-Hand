#include "http_api.h"

#include <ArduinoJson.h>
#include <WebServer.h>
#include <WiFi.h>

#include "cloud_client.h"
#include "config.h"
#include "hand_controller.h"
#include "wifi_manager.h"

namespace http_api {
namespace {
WebServer server(80);
const char* HEADER_KEYS[] = {"X-Device-Token"};

const char PORTAL_HTML[] PROGMEM = R"rawliteral(<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BIONIC HAND // WI-FI SETUP</title>
<style>
  :root,[data-theme="light"]{
    --bg:#FAFAFA;--surface:#FFFFFF;--surface-alt:#F4F4F5;--pill:#FFFFFF;
    --hud:rgba(250,250,250,.92);--border:#E4E4E7;--border-hi:#D4D4D8;
    --text:#18181B;--muted:#52525B;--dim:#71717A;--cyan:#007A8C;
    --emerald:#059669;--red:#DC2626;--dot:rgba(24,24,27,.10);--grid:rgba(24,24,27,.04);
    --btn-bg:#18181B;--btn-ink:#FFFFFF;
  }
  [data-theme="dark"]{
    --bg:#09090B;--surface:#111114;--surface-alt:#18181B;--pill:#18181B;
    --hud:rgba(9,9,11,.90);--border:#27272A;--border-hi:#3F3F46;
    --text:#F4F4F5;--muted:#A1A1AA;--dim:#71717A;--cyan:#00F0FF;
    --emerald:#10B981;--red:#EF4444;--dot:rgba(255,255,255,.07);--grid:rgba(255,255,255,.03);
    --btn-bg:#F4F4F5;--btn-ink:#09090B;
  }
  *{box-sizing:border-box}
  body{
    margin:0;min-height:100vh;color:var(--text);background-color:var(--bg);
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:13px;line-height:1.5;
    -webkit-font-smoothing:antialiased;
    background-image:
      radial-gradient(var(--dot) 1px,transparent 1px),
      linear-gradient(to right,var(--grid) 1px,transparent 1px),
      linear-gradient(to bottom,var(--grid) 1px,transparent 1px);
    background-size:24px 24px,120px 120px,120px 120px;
  }
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.06em;text-transform:uppercase}
  .nav{position:sticky;top:0;z-index:20;height:64px;background:var(--hud);backdrop-filter:blur(8px);border-bottom:1px solid var(--border)}
  .nav-in{max-width:640px;height:100%;margin:0 auto;padding:0 20px;border-left:1px solid var(--border);border-right:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px}
  .brand{display:inline-flex;align-items:center;gap:10px;color:var(--text);font-weight:700;font-size:13px;text-decoration:none}
  .nav-r{display:flex;align-items:center;gap:8px}
  .pill{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:4px;border:1px solid var(--border);background:var(--pill);font-size:11px;font-weight:600;color:var(--text)}
  .pill.live{border-color:rgba(5,150,105,.45)}
  .pill.off{border-color:rgba(220,38,38,.35)}
  .dot{width:7px;height:7px;border-radius:50%;background:var(--red);box-shadow:0 0 0 3px rgba(220,38,38,.18)}
  .pill.live .dot{background:var(--emerald);box-shadow:0 0 0 3px rgba(16,185,129,.22)}
  .shell{max-width:640px;min-height:calc(100vh - 64px);margin:0 auto;padding:24px 20px 48px;border-left:1px solid var(--border);border-right:1px solid var(--border)}
  .kicker{font-size:11px;font-weight:600;color:var(--cyan);margin-bottom:4px}
  h1{font-size:20px;font-weight:600;letter-spacing:-.02em;margin:0 0 4px}
  .sub{margin:0 0 18px;color:var(--muted);font-size:12.5px}
  .frame{position:relative}
  .ch{position:absolute;font-size:12px;line-height:1;color:var(--border-hi);user-select:none;pointer-events:none;z-index:2}
  .tl{top:-7px;left:-7px}.tr{top:-7px;right:-7px}.bl{bottom:-7px;left:-7px}.br{bottom:-7px;right:-7px}
  .card{background:var(--surface);border:1px solid var(--border);border-radius:4px;padding:18px}
  .card-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:12px;margin-bottom:14px;border-bottom:1px solid var(--border);font-size:11px;color:var(--muted);font-weight:600}
  .scan-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
  label{display:block;font-size:11px;font-weight:600;color:var(--muted);margin:12px 0 5px}
  input{width:100%;padding:9px 11px;border-radius:4px;border:1px solid var(--border);background:var(--surface-alt);color:var(--text);font-family:inherit;font-size:13px;outline:none;transition:border-color .15s}
  input:focus{border-color:var(--cyan)}
  button,.cta{font-family:inherit;border-radius:4px;font-size:12px;font-weight:600;cursor:pointer;transition:background-color .15s,border-color .15s,color .15s}
  .btn-p{width:100%;margin-top:16px;padding:10px 14px;border:1px solid var(--btn-bg);background:var(--btn-bg);color:var(--btn-ink)}
  .btn-p:hover{background:var(--cyan);border-color:var(--cyan);color:#FFF}
  .btn-g{padding:6px 10px;border:1px solid var(--border);background:var(--surface-alt);color:var(--text)}
  .btn-g:hover{border-color:var(--border-hi)}
  .nets{margin:8px 0 14px;display:flex;flex-direction:column;gap:5px}
  .net{display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:var(--surface-alt);border:1px solid var(--border);border-radius:4px;cursor:pointer;font-size:12px}
  .net:hover{border-color:var(--cyan)}
  .rssi{font-size:10.5px;color:var(--dim)}
  .msg{margin-top:14px;padding:10px 12px;border-radius:4px;background:var(--surface-alt);font-size:12px;display:none}
  .ok{border:1px solid rgba(5,150,105,.55);color:var(--emerald)}
  .err{border:1px solid rgba(220,38,38,.55);color:var(--red)}
  .cta{display:none;margin-top:12px;padding:10px 14px;text-align:center;text-decoration:none;background:var(--emerald);color:#FFF;border:1px solid var(--emerald)}
</style>
</head>
<body>
<header class="nav">
  <div class="nav-in">
    <span class="brand mono">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="22" height="22" rx="3" stroke="currentColor" stroke-width="1.5"/>
        <path d="M7.5 16.5V9.5M10.5 16.5V6.5M13.5 16.5V7.5M16.5 16.5V10M6 13L7.5 11.5" stroke="var(--cyan)" stroke-width="1.5" stroke-linecap="square"/>
        <rect x="10" y="18.2" width="4" height="1.5" fill="currentColor"/>
      </svg>
      <span>BIONIC HAND // WI-FI</span>
    </span>
    <div class="nav-r">
      <span id="espPill" class="pill mono off"><span class="dot"></span><span id="espTxt">AP SETUP</span></span>
      <button type="button" id="themeBtn" class="btn-g mono" onclick="toggleTheme()">DARK</button>
    </div>
  </div>
</header>
<main class="shell">
  <div class="kicker mono">PORTABLE PROVISIONING // CAPTIVE BRIDGE</div>
  <h1>ESP32 Wi-Fi &amp; Cloud Setup</h1>
  <p class="sub">Connect the 5-DoF bionic arm to Wi-Fi. Once connected, this hotspot closes automatically and redirects you to the Vercel actuation console.</p>
  <div class="frame">
    <span class="ch tl mono">+</span><span class="ch tr mono">+</span>
    <span class="ch bl mono">+</span><span class="ch br mono">+</span>
    <section class="card">
      <div class="card-hd mono">
        <span>HARDWARE // NETWORK CREDENTIALS</span>
        <span>SoftAP 192.168.4.1</span>
      </div>
      <div class="scan-row">
        <span class="mono" style="font-size:11px;color:var(--dim)">AVAILABLE 2.4 GHZ SSIDS</span>
        <button type="button" class="btn-g mono" onclick="scan()">Scan Networks</button>
      </div>
      <div id="nets" class="nets"></div>
      <form onsubmit="return save(event)">
        <label class="mono">Wi-Fi Name (SSID)</label>
        <input id="ssid" required maxlength="32" placeholder="Tap a network above or type SSID">
        <label class="mono">Wi-Fi Password</label>
        <input id="pass" type="password" maxlength="64" placeholder="Leave empty if open network">
        <details style="margin-top:12px">
          <summary class="mono" style="font-size:11px;color:var(--dim);cursor:pointer">ADVANCED // VERCEL URL &amp; TOKEN</summary>
          <label class="mono">Vercel Control URL</label>
          <input id="cloud" type="url" maxlength="160" pattern="https://.*" value="https://ai-bionic-hand.vercel.app" placeholder="https://ai-bionic-hand.vercel.app">
          <label class="mono">Current Device Token (only if changing URL/token)</label>
          <input id="cur" type="password" maxlength="64" placeholder="Optional unless changing URL or token">
          <label class="mono">New Device Token (optional)</label>
          <input id="tok" type="password" maxlength="64" placeholder="Leave blank to keep current">
        </details>
        <button type="submit" class="btn-p mono">Save &amp; Connect</button>
      </form>
      <div id="msg" class="msg"></div>
      <a id="go" class="cta mono" href="https://ai-bionic-hand.vercel.app">Open Vercel Console &rarr;</a>
    </section>
  </div>
</main>
<script>
const DEFAULT_CLOUD = 'https://ai-bionic-hand.vercel.app';
let pollTimer = null;
let redirecting = false;
function toggleTheme(){
  const r = document.documentElement;
  const next = r.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  r.setAttribute('data-theme', next);
  document.getElementById('themeBtn').textContent = next === 'light' ? 'DARK' : 'LIGHT';
}
function setPill(connected){
  const p = document.getElementById('espPill');
  const t = document.getElementById('espTxt');
  p.className = 'pill mono ' + (connected ? 'live' : 'off');
  t.textContent = connected ? 'ESP CONNECTED' : 'AP SETUP';
}
function targetUrl(){
  const v = (document.getElementById('cloud').value || '').trim();
  return v || DEFAULT_CLOUD;
}
function triggerRedirect(){
  if(redirecting) return;
  redirecting = true;
  const u = targetUrl();
  const a = document.getElementById('go');
  a.href = u;
  a.style.display = 'block';
  window.location.replace(u);
}
async function loadCurrent(){
  try{
    const r = await fetch('/api/wifi/status');
    const d = await r.json();
    if(d.ssid) document.getElementById('ssid').value = d.ssid;
    if(d.cloud_url) document.getElementById('cloud').value = d.cloud_url;
    setPill(!!d.connected);
    if(d.connected){
      const a = document.getElementById('go');
      a.href = targetUrl();
      a.style.display = 'block';
      show('Connected to '+d.ssid+' ('+d.ip+'). Switching off setup hotspot and opening Vercel...', true);
      setTimeout(triggerRedirect, 6500);
    }
  }catch(e){}
}
async function pollStatus(){
  try{
    const r = await fetch('/api/wifi/status', {cache:'no-store'});
    if(!r.ok) return;
    const d = await r.json();
    setPill(!!d.connected);
    if(d.connected){
      clearInterval(pollTimer);
      pollTimer = null;
      const a = document.getElementById('go');
      a.href = targetUrl();
      a.style.display = 'block';
      show('ESP32 online on "'+d.ssid+'" ('+d.ip+')! Redirecting to Vercel in 6s...', true);
      setTimeout(triggerRedirect, 6500);
    }
  }catch(e){
    clearInterval(pollTimer);
    pollTimer = null;
    triggerRedirect();
  }
}
async function scan(){
  const box = document.getElementById('nets');
  box.innerHTML = '<div class="net mono">Scanning 2.4 GHz spectrum...</div>';
  try{
    const r = await fetch('/api/wifi/scan');
    const d = await r.json();
    box.innerHTML = '';
    (d.networks||[]).forEach(n=>{
      const el = document.createElement('div');
      el.className = 'net';
      el.innerHTML = '<span>'+escapeHtml(n.ssid)+'</span><span class="rssi mono">'+n.rssi+' dBm</span>';
      el.onclick = ()=>{ document.getElementById('ssid').value = n.ssid; };
      box.appendChild(el);
    });
    if(!d.networks || !d.networks.length) box.innerHTML = '<div class="net">No networks found</div>';
  }catch(e){ box.innerHTML = '<div class="net">Scan failed</div>'; }
}
async function save(ev){
  ev.preventDefault();
  redirecting = false;
  show('Saving and connecting ESP32 to Wi-Fi...', true);
  const body = {
    ssid: document.getElementById('ssid').value,
    password: document.getElementById('pass').value,
    cloud_url: targetUrl(),
    current_token: document.getElementById('cur').value,
    device_token: document.getElementById('tok').value
  };
  try{
    const r = await fetch('/api/wifi/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d = await r.json();
    if(r.ok){
      show('Saved! Connecting to "'+body.ssid+'". Waiting for ESP32 confirmation...', true);
      if(pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(pollStatus, 1000);
    } else {
      show(d.message || d.error || 'Failed to save', false);
    }
  }catch(e){ show('Request failed: '+e, false); }
  return false;
}
function show(txt, ok){
  const m = document.getElementById('msg');
  m.textContent = txt;
  m.className = 'msg ' + (ok ? 'ok' : 'err');
  m.style.display = 'block';
}
function escapeHtml(s){ return s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
loadCurrent();
</script>
</body>
</html>)rawliteral";

void sendJson(int code, const JsonDocument& doc) {
  String body;
  serializeJson(doc, body);
  server.send(code, "application/json", body);
}

void sendError(int code, const char* error, const char* message = nullptr) {
  JsonDocument doc;
  doc["error"] = error;
  if (message) doc["message"] = message;
  sendJson(code, doc);
}

// Constant-time comparison so the token cannot be guessed byte by byte from timing.
bool tokenMatches(const String& provided) {
  const String expected = wifi_manager::deviceToken();
  size_t n = expected.length();
  if (provided.length() != n || n == 0) return false;
  uint8_t diff = 0;
  for (size_t i = 0; i < n; i++) diff |= (uint8_t)provided[i] ^ (uint8_t)expected[i];
  return diff == 0;
}

bool authorized() {
  if (tokenMatches(server.header("X-Device-Token"))) return true;
  sendError(401, "unauthorized");
  return false;
}

void fillRecord(JsonDocument& doc, const CommandRecord& r) {
  doc["command_id"] = r.id;
  doc["status"] = toString(r.state);
  if (r.error[0]) doc["error"] = r.error;
  else doc["error"] = nullptr;
}

// The setup pages answer only while the hotspot is open, and only to clients that
// joined the hotspot itself (WPA2): devices on the home/lab network never see them.
bool viaSetupHotspot() {
  return wifi_manager::portalActive() && server.client().localIP() == WiFi.softAPIP();
}

bool portalAllowed() {
  if (viaSetupHotspot()) return true;
  sendError(403, "portal_closed", "Join the BionicHand-Setup hotspot; open it via serial (`wifi portal`) or POST /api/v1/wifi/portal");
  return false;
}

void handlePortalPage() {
  if (!portalAllowed()) return;
  server.send_P(200, "text/html; charset=utf-8", PORTAL_HTML);
}

void handlePortalRedirect() {
  if (!viaSetupHotspot()) return sendError(404, "not_found");
  server.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/wifi", true);
  server.send(302, "text/plain", "");
}

void handleWifiStatus() {
  if (!portalAllowed()) return;
  JsonDocument doc;
  doc["ssid"] = wifi_manager::currentSsid();
  doc["cloud_url"] = wifi_manager::cloudUrl();
  doc["connected"] = wifi_manager::connected();
  doc["cloud_ok"] = cloud_client::lastSyncOk();
  doc["ip"] = wifi_manager::localIpString();
  doc["portal"] = wifi_manager::portalActive();
  sendJson(200, doc);
}

void handleWifiScan() {
  if (!portalAllowed()) return;
  int n = WiFi.scanNetworks(false, false);
  JsonDocument doc;
  JsonArray arr = doc["networks"].to<JsonArray>();
  for (int i = 0; i < n && i < 15; i++) {
    String s = WiFi.SSID(i);
    if (s.isEmpty()) continue;
    JsonObject o = arr.add<JsonObject>();
    o["ssid"] = s;
    o["rssi"] = WiFi.RSSI(i);
  }
  WiFi.scanDelete();
  sendJson(200, doc);
}

void handleWifiSave() {
  if (!portalAllowed()) return;
  const String& body = server.arg("plain");
  if (body.length() == 0 || body.length() > MAX_BODY_BYTES) return sendError(400, "bad_body_size");
  JsonDocument doc;
  if (deserializeJson(doc, body)) return sendError(400, "invalid_json");
  String ssid = doc["ssid"] | "";
  String pass = doc["password"] | "";
  String cloud = doc["cloud_url"] | "";
  String tok = doc["device_token"] | "";
  cloud.trim();
  tok.trim();
  while (cloud.endsWith("/")) cloud.remove(cloud.length() - 1);
  if (!cloud.isEmpty() && !cloud.startsWith("https://") && !(CLOUD_ALLOW_PLAIN_HTTP && cloud.startsWith("http://"))) {
    return sendError(400, "invalid_cloud_url", "Cloud URL must start with https://");
  }
  const String existingCloud = wifi_manager::cloudUrl();
  const bool changingCloudOrToken = (!tok.isEmpty()) || (!cloud.isEmpty() && cloud != existingCloud);
  if (changingCloudOrToken && !tokenMatches(doc["current_token"] | "")) {
    return sendError(401, "unauthorized", "Current device token is required to change Vercel URL or device token");
  }
  if (!wifi_manager::saveConfig(ssid, pass, cloud.isEmpty() ? existingCloud : cloud, tok)) {
    return sendError(400, "invalid_wifi_config", "SSID required (1-32 chars), valid lengths");
  }
  wifi_manager::scheduleConnect(800);
  JsonDocument out;
  out["saved"] = true;
  out["ssid"] = wifi_manager::currentSsid();
  sendJson(200, out);
}

void handleOpenPortalApi() {
  if (!authorized()) return;
  wifi_manager::startPortal();
  if (!wifi_manager::portalActive()) {
    return sendError(500, "portal_not_started", "Failed to start setup hotspot");
  }
  JsonDocument out;
  out["portal"] = true;
  out["ap_ssid"] = WIFI_AP_SSID;
  out["ap_ip"] = WiFi.softAPIP().toString();
  sendJson(200, out);
}

void handleHealth() {
  HealthSnapshot s = hand.snapshot();
  JsonDocument doc;
  doc["device"] = DEVICE_NAME;
  doc["firmware"] = FW_VERSION;
  doc["protocol"] = PROTOCOL_VERSION;
  doc["state"] = toString(s.state);
  doc["uptime_ms"] = millis();
  doc["actuators"] = ACTUATOR_COUNT;
  if (s.current_id[0]) doc["current_command_id"] = s.current_id;
  else doc["current_command_id"] = nullptr;
  doc["wifi_rssi"] = wifi_manager::rssi();
  doc["calibrated"] = s.calibrated;
  doc["driver_ok"] = s.driver_ok;
  doc["energized"] = s.energized;
  doc["cloud_configured"] = !wifi_manager::cloudUrl().isEmpty();
  JsonArray pose = doc["pose"].to<JsonArray>();
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) pose.add(s.pose[a]);
  if (s.last_error[0]) doc["last_error"] = s.last_error;
  sendJson(200, doc);
}

void handleCommand() {
  if (!authorized()) return;
  const String& body = server.arg("plain");
  if (body.length() == 0 || body.length() > MAX_BODY_BYTES) return sendError(400, "bad_body_size");
  JsonDocument doc;
  if (deserializeJson(doc, body)) return sendError(400, "invalid_json");

  Command cmd{};
  if (const char* err = parseCommand(doc, cmd)) return sendError(400, err);

  SubmitResult r = hand.submit(cmd);
  JsonDocument out;
  switch (r.outcome) {
    case SubmitOutcome::Accepted:
      fillRecord(out, r.record);
      out["duplicate"] = false;
      return sendJson(202, out);
    case SubmitOutcome::Duplicate:
      fillRecord(out, r.record);
      out["duplicate"] = true;
      return sendJson(200, out);
    case SubmitOutcome::Busy:        return sendError(409, "busy");
    case SubmitOutcome::EstopActive: return sendError(423, "estop_active");
    case SubmitOutcome::NotReady:    return sendError(503, "not_ready", r.error);
    case SubmitOutcome::Invalid:     return sendError(400, "invalid_command", r.error);
  }
}

void handleCommandStatus() {
  if (!authorized()) return;
  if (!server.hasArg("id")) return sendError(400, "missing_id");
  CommandRecord r{};
  JsonDocument out;
  if (hand.findCommand(server.arg("id").c_str(), r)) {
    fillRecord(out, r);
  } else {
    out["command_id"] = server.arg("id");
    out["status"] = "unknown";
    out["error"] = nullptr;
  }
  sendJson(200, out);
}

void handleStop() {
  if (!authorized()) return;
  hand.emergencyStop("api");
  JsonDocument out;
  out["state"] = toString(hand.snapshot().state);
  sendJson(200, out);
}

void handleReset() {
  if (!authorized()) return;
  if (!hand.reset()) return sendError(503, "driver_not_found");
  JsonDocument out;
  out["state"] = toString(hand.snapshot().state);
  sendJson(200, out);
}
}  // namespace

// Strict parse: every field type and range is checked BEFORE narrowing to small ints.
const char* parseCommand(const JsonDocument& doc, Command& cmd) {
  if (!(doc["type"].is<const char*>()) || strcmp(doc["type"].as<const char*>(), "execute_gesture") != 0)
    return "bad_type";
  if (!doc["command_id"].is<const char*>()) return "bad_command_id";
  const char* id = doc["command_id"];
  size_t idLen = strlen(id);
  if (idLen < 1 || idLen > COMMAND_ID_MAX) return "bad_command_id";
  for (size_t i = 0; i < idLen; i++)
    if (!(isalnum((unsigned char)id[i]) || id[i] == '-' || id[i] == '_')) return "bad_command_id";
  strcpy(cmd.id, id);

  const char* gid = doc["gesture_id"].is<const char*>() ? doc["gesture_id"].as<const char*>() : "";
  strncpy(cmd.gesture_id, gid, GESTURE_ID_MAX);
  cmd.gesture_id[GESTURE_ID_MAX] = '\0';

  if (!doc["return_to_rest"].isNull() && !doc["return_to_rest"].is<bool>()) return "bad_return_to_rest";
  cmd.return_to_rest = doc["return_to_rest"].is<bool>() ? doc["return_to_rest"].as<bool>() : true;

  if (!doc["frames"].is<JsonArrayConst>()) return "bad_frames";
  JsonArrayConst frames = doc["frames"].as<JsonArrayConst>();
  if (frames.size() < 1 || frames.size() > MAX_FRAMES) return "bad_frame_count";
  cmd.frame_count = 0;
  for (JsonVariantConst fv : frames) {
    Frame& f = cmd.frames[cmd.frame_count++];
    if (!fv["p"].is<JsonArrayConst>()) return "bad_positions";
    JsonArrayConst p = fv["p"].as<JsonArrayConst>();
    if (p.size() != ACTUATOR_COUNT) return "bad_actuator_count";
    uint8_t a = 0;
    for (JsonVariantConst v : p) {
      if (!v.is<int>()) return "bad_positions";
      int value = v.as<int>();
      if (value < 0 || value > 100) return "position_out_of_range";
      f.p[a++] = (uint8_t)value;
    }
    if (!fv["move_ms"].is<int>() || !fv["hold_ms"].is<int>()) return "bad_timing";
    int move = fv["move_ms"].as<int>(), hold = fv["hold_ms"].as<int>();
    if (move < 0 || move > 60000 || hold < 0 || hold > 60000) return "bad_timing";
    f.move_ms = (uint16_t)move;
    f.hold_ms = (uint16_t)hold;
  }
  return nullptr;  // range rules (speed, totals) are checked by HandController::submit
}

void begin() {
  server.collectHeaders(HEADER_KEYS, 1);
  // Protocol v1 LAN API
  server.on("/api/v1/health", HTTP_GET, handleHealth);
  server.on("/api/v1/commands", HTTP_POST, handleCommand);
  server.on("/api/v1/command", HTTP_GET, handleCommandStatus);
  server.on("/api/v1/stop", HTTP_POST, handleStop);
  server.on("/api/v1/reset", HTTP_POST, handleReset);
  server.on("/api/v1/wifi/portal", HTTP_POST, handleOpenPortalApi);

  // Captive portal (active when SoftAP setup mode is open)
  server.on("/", HTTP_GET, handlePortalPage);
  server.on("/wifi", HTTP_GET, handlePortalPage);
  server.on("/api/wifi/status", HTTP_GET, handleWifiStatus);
  server.on("/api/wifi/scan", HTTP_GET, handleWifiScan);
  server.on("/api/wifi/save", HTTP_POST, handleWifiSave);
  server.on("/generate_204", HTTP_GET, handlePortalRedirect);
  server.on("/gen_204", HTTP_GET, handlePortalRedirect);
  server.on("/hotspot-detect.html", HTTP_GET, handlePortalRedirect);
  server.on("/library/test/success.html", HTTP_GET, handlePortalRedirect);
  server.on("/fwlink", HTTP_GET, handlePortalRedirect);
  server.on("/connecttest.txt", HTTP_GET, handlePortalRedirect);
  server.on("/redirect", HTTP_GET, handlePortalRedirect);
  server.on("/canonical.html", HTTP_GET, handlePortalRedirect);
  server.on("/ncsi.txt", HTTP_GET, handlePortalRedirect);

  server.onNotFound(handlePortalRedirect);
  server.begin();
  Serial.println("[http] listening on port 80");
}

void update() { server.handleClient(); }
}  // namespace http_api
