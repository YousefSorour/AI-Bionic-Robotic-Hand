#include "cloud_client.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

#include "cloud_ca.h"
#include "config.h"
#include "hand_controller.h"
#include "http_api.h"
#include "wifi_manager.h"

namespace cloud_client {
namespace {
uint32_t lastSyncAt = 0;
uint32_t nextIntervalMs = CLOUD_SYNC_IDLE_MS;
bool syncOk = false;
bool reportedFailure = false;
bool warnedInsecureUrl = false;
WiFiClient plainClient;
WiFiClientSecure secureClient;
HTTPClient http;

void syncOnce(const String& baseUrl, const String& token) {
  HealthSnapshot s = hand.snapshot();
  JsonDocument payload;
  payload["device"] = DEVICE_NAME;
  payload["firmware"] = FW_VERSION;
  payload["protocol"] = PROTOCOL_VERSION;
  payload["state"] = toString(s.state);
  payload["uptime_ms"] = millis();
  payload["actuators"] = ACTUATOR_COUNT;
  if (s.current_id[0]) payload["current_command_id"] = s.current_id;
  else payload["current_command_id"] = nullptr;
  payload["wifi_rssi"] = wifi_manager::rssi();
  payload["calibrated"] = s.calibrated;
  payload["driver_ok"] = s.driver_ok;
  payload["energized"] = s.energized;
  JsonArray pose = payload["pose"].to<JsonArray>();
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) pose.add(s.pose[a]);
  if (s.last_error[0]) payload["last_error"] = s.last_error;

  CommandRecord hist[6]{};
  uint8_t histCount = hand.copyHistory(hist, 6);
  JsonArray cmds = payload["recent_commands"].to<JsonArray>();
  for (uint8_t i = 0; i < histCount; i++) {
    JsonObject c = cmds.add<JsonObject>();
    c["command_id"] = hist[i].id;
    c["status"] = toString(hist[i].state);
    if (hist[i].error[0]) c["error"] = hist[i].error;
    else c["error"] = nullptr;
  }

  String body;
  serializeJson(payload, body);
  String endpoint = baseUrl + "/api/v1/device/sync";

  http.setReuse(true);
  http.setTimeout(CLOUD_HTTP_TIMEOUT_MS);
  const bool https = baseUrl.startsWith("https://");
  bool begun = https ? http.begin(secureClient, endpoint) : http.begin(plainClient, endpoint);
  if (!begun) {
    syncOk = false;
    return;
  }
  http.addHeader("Content-Type", "application/json");
  if (!token.isEmpty()) http.addHeader("X-Device-Token", token);

  int code = http.POST(body);
  if (code != 200) {
    // A negative code on https is usually a TLS failure: the server's certificate
    // does not chain to a root in cloud_ca.h (or the URL is not the real site).
    if (syncOk || !reportedFailure) {
      Serial.printf("[cloud] sync failed: HTTP %d (%s)\n", code, HTTPClient::errorToString(code).c_str());
      reportedFailure = true;
    }
    syncOk = false;
    http.end();
    return;
  }

  String respBody = http.getString();
  http.end();
  syncOk = true;
  reportedFailure = false;

  JsonDocument resp;
  if (deserializeJson(resp, respBody)) return;

  if (resp["stop"] | false) {
    hand.emergencyStop("cloud");
    nextIntervalMs = CLOUD_SYNC_ACTIVE_MS;
    return;
  }
  if (resp["reset"] | false) {
    hand.reset();
  }
  if (resp["command"].is<JsonObjectConst>()) {
    JsonDocument cmdDoc;
    cmdDoc.set(resp["command"]);
    Command cmd{};
    if (const char* err = http_api::parseCommand(cmdDoc, cmd)) {
      Serial.printf("[cloud] rejected bad command: %s\n", err);
    } else {
      hand.submit(cmd);
      // Sync quickly right after accepting a command so the UI sees executing/completed.
      nextIntervalMs = CLOUD_SYNC_ACTIVE_MS;
      return;
    }
  }
  nextIntervalMs = (hand.snapshot().state == DeviceState::Executing) ? CLOUD_SYNC_ACTIVE_MS : CLOUD_SYNC_IDLE_MS;
}

// Plain http:// would send the device token in clear text and let anyone on the
// path inject commands, so it is refused unless explicitly enabled for LAN testing.
bool urlAllowed(const String& baseUrl) {
  if (baseUrl.startsWith("https://")) return true;
  if (CLOUD_ALLOW_PLAIN_HTTP && baseUrl.startsWith("http://")) return true;
  if (!warnedInsecureUrl) {
    Serial.printf("[cloud] refusing cloud URL \"%s\": must start with https://\n", baseUrl.c_str());
    warnedInsecureUrl = true;
  }
  return false;
}
}  // namespace

void begin() {
  // Verify the server certificate against the pinned roots in cloud_ca.h, so a
  // device on the same network cannot impersonate the web app and send commands.
  secureClient.setCACert(CLOUD_ROOT_CA_BUNDLE);
  secureClient.setTimeout(CLOUD_HTTP_TIMEOUT_MS / 1000 + 1);
  plainClient.setTimeout(CLOUD_HTTP_TIMEOUT_MS / 1000 + 1);
}

void update(uint32_t now) {
  if (!wifi_manager::connected()) return;
  String baseUrl = wifi_manager::cloudUrl();
  if (baseUrl.isEmpty() || !urlAllowed(baseUrl)) return;
  if (now - lastSyncAt < nextIntervalMs) return;
  lastSyncAt = now;
  syncOnce(baseUrl, wifi_manager::deviceToken());
}

bool lastSyncOk() { return syncOk; }
}  // namespace cloud_client
