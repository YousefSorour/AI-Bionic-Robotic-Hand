#include "cloud_client.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFiClient.h>
#include <WiFiClientSecure.h>

#include "config.h"
#include "hand_controller.h"
#include "http_api.h"
#include "wifi_manager.h"

namespace cloud_client {
namespace {
uint32_t lastSyncAt = 0;
uint32_t nextIntervalMs = CLOUD_SYNC_IDLE_MS;
bool syncOk = false;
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
  bool begun = baseUrl.startsWith("https://") ? http.begin(secureClient, endpoint)
                                              : http.begin(plainClient, endpoint);
  if (!begun) {
    syncOk = false;
    return;
  }
  http.addHeader("Content-Type", "application/json");
  if (!token.isEmpty()) http.addHeader("X-Device-Token", token);

  int code = http.POST(body);
  if (code != 200) {
    if (syncOk) Serial.printf("[cloud] sync HTTP %d\n", code);
    syncOk = false;
    http.end();
    return;
  }

  String respBody = http.getString();
  http.end();
  syncOk = true;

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
}  // namespace

void begin() {
  // Lab prototype: accept Vercel TLS certs without pinning root CAs that expire.
  secureClient.setInsecure();
  secureClient.setTimeout(CLOUD_HTTP_TIMEOUT_MS / 1000 + 1);
  plainClient.setTimeout(CLOUD_HTTP_TIMEOUT_MS / 1000 + 1);
}

void update(uint32_t now) {
  if (!wifi_manager::connected()) return;
  String baseUrl = wifi_manager::cloudUrl();
  if (baseUrl.isEmpty()) return;
  if (now - lastSyncAt < nextIntervalMs) return;
  lastSyncAt = now;
  syncOnce(baseUrl, wifi_manager::deviceToken());
}

bool lastSyncOk() { return syncOk; }
}  // namespace cloud_client
