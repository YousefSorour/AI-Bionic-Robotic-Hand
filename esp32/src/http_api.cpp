#include "http_api.h"

#include <ArduinoJson.h>
#include <WebServer.h>

#include "config.h"
#include "hand_controller.h"
#include "secrets.h"
#include "wifi_manager.h"

namespace http_api {
namespace {
WebServer server(80);
const char* HEADER_KEYS[] = {"X-Device-Token"};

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
bool authorized() {
  const String provided = server.header("X-Device-Token");
  const char* expected = DEVICE_TOKEN;
  size_t n = strlen(expected);
  if (provided.length() != n || n == 0) {
    sendError(401, "unauthorized");
    return false;
  }
  uint8_t diff = 0;
  for (size_t i = 0; i < n; i++) diff |= (uint8_t)provided[i] ^ (uint8_t)expected[i];
  if (diff != 0) {
    sendError(401, "unauthorized");
    return false;
  }
  return true;
}

void fillRecord(JsonDocument& doc, const CommandRecord& r) {
  doc["command_id"] = r.id;
  doc["status"] = toString(r.state);
  if (r.error[0]) doc["error"] = r.error;
  else doc["error"] = nullptr;
}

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

void begin() {
  server.collectHeaders(HEADER_KEYS, 1);
  server.on("/api/v1/health", HTTP_GET, handleHealth);
  server.on("/api/v1/commands", HTTP_POST, handleCommand);
  server.on("/api/v1/command", HTTP_GET, handleCommandStatus);
  server.on("/api/v1/stop", HTTP_POST, handleStop);
  server.on("/api/v1/reset", HTTP_POST, handleReset);
  server.onNotFound([] { sendError(404, "not_found"); });
  server.begin();
  Serial.println("[http] listening on port 80");
}

void update() { server.handleClient(); }
}  // namespace http_api
