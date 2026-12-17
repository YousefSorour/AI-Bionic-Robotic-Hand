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
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bionic Hand Wi-Fi Setup</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:16px}
  .card{max-width:440px;margin:0 auto;background:#1e293b;border-radius:14px;padding:20px;box-shadow:0 8px 30px rgba(0,0,0,.35)}
  h1{font-size:20px;margin:0 0 6px}
  .sub{color:#94a3b8;font-size:13px;margin:0 0 16px}
  label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:15px}
  button{width:100%;padding:12px;margin-top:16px;border:0;border-radius:10px;background:#3b82f6;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
  button.sec{background:#334155;margin-top:8px;font-size:13px;padding:9px}
  .nets{margin:10px 0;display:flex;flex-direction:column;gap:6px}
  .net{display:flex;justify-content:space-between;padding:8px 10px;background:#0f172a;border:1px solid #334155;border-radius:8px;cursor:pointer;font-size:13px}
  .msg{margin-top:12px;padding:10px;border-radius:8px;background:#0f172a;font-size:13px;display:none}
  .ok{border:1px solid #22c55e;color:#86efac}
  .err{border:1px solid #ef4444;color:#fca5a5}
</style>
</head>
<body>
<div class="card">
  <h1>AI Bionic Hand Setup</h1>
  <p class="sub">Connect the robotic arm to Wi-Fi and optionally link your Vercel control URL.
  Saving requires the current device token (DEVICE_TOKEN in secrets.h).</p>
  <button type="button" class="sec" onclick="scan()">Scan Wi-Fi Networks</button>
  <div id="nets" class="nets"></div>
  <form onsubmit="return save(event)">
    <label>Wi-Fi Name (SSID)</label>
    <input id="ssid" required maxlength="32" placeholder="e.g. MyWiFi">
    <label>Wi-Fi Password</label>
    <input id="pass" type="password" maxlength="64" placeholder="Leave empty if open network">
    <label>Vercel Control URL</label>
    <input id="cloud" type="url" maxlength="160" pattern="https://.*" value="https://ai-bionic-hand.vercel.app" placeholder="https://ai-bionic-hand.vercel.app">
    <label>Current Device Token (required)</label>
    <input id="cur" type="password" required maxlength="64" placeholder="Token currently on the device">
    <label>New Device Token (optional)</label>
    <input id="tok" type="password" maxlength="64" placeholder="Leave blank to keep current">
    <button type="submit">Save &amp; Connect</button>
  </form>
  <div id="msg" class="msg"></div>
  <a id="go" href="https://ai-bionic-hand.vercel.app" style="display:none;margin-top:12px;text-align:center;padding:12px;border-radius:10px;background:#10b981;color:#041a28;font-weight:700;text-decoration:none">Open Vercel Control &rarr;</a>
</div>
<script>
const DEFAULT_CLOUD = 'https://ai-bionic-hand.vercel.app';
let pollTimer = null;
let redirecting = false;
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
    // Once AP closes and phone falls back onto internet, go straight to Vercel.
    clearInterval(pollTimer);
    pollTimer = null;
    triggerRedirect();
  }
}
async function scan(){
  const box = document.getElementById('nets');
  box.innerHTML = '<div class="net">Scanning...</div>';
  try{
    const r = await fetch('/api/wifi/scan');
    const d = await r.json();
    box.innerHTML = '';
    (d.networks||[]).forEach(n=>{
      const el = document.createElement('div');
      el.className = 'net';
      el.innerHTML = '<span>'+escapeHtml(n.ssid)+'</span><span>'+n.rssi+' dBm</span>';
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
  // Knowing the hotspot password is not enough to re-point the hand: changing Wi-Fi,
  // cloud URL or token also needs the token that is on the device right now.
  if (!tokenMatches(doc["current_token"] | "")) {
    return sendError(401, "unauthorized", "Current device token is wrong");
  }
  cloud.trim();
  if (!cloud.isEmpty() && !cloud.startsWith("https://") && !(CLOUD_ALLOW_PLAIN_HTTP && cloud.startsWith("http://"))) {
    return sendError(400, "invalid_cloud_url", "Cloud URL must start with https://");
  }
  if (!wifi_manager::saveConfig(ssid, pass, cloud, tok)) {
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
    return sendError(500, "portal_not_started", "Set a real WIFI_AP_PASSWORD in secrets.h");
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
