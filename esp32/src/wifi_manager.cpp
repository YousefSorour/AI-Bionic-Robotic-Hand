#include "wifi_manager.h"

#include <ESPmDNS.h>
#include <WiFi.h>

#include "config.h"
#include "secrets.h"

namespace wifi_manager {
namespace {
bool wasConnected = false;
bool mdnsStarted = false;
uint32_t lastAttempt = 0;
}  // namespace

void begin() {
  WiFi.mode(WIFI_STA);
  WiFi.setHostname(DEVICE_NAME);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
#if WIFI_REDUCED_TX_POWER
  WiFi.setTxPower(WIFI_POWER_8_5dBm);  // workaround for some ESP32-C3 SuperMini boards
#endif
  lastAttempt = millis();
  Serial.printf("[wifi] connecting to \"%s\"...\n", WIFI_SSID);
}

void update(uint32_t now) {
  bool isConnected = WiFi.status() == WL_CONNECTED;
  if (isConnected && !wasConnected) {
    Serial.printf("[wifi] connected, IP %s, RSSI %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
    if (!mdnsStarted && MDNS.begin(DEVICE_NAME)) {
      MDNS.addService("http", "tcp", 80);
      mdnsStarted = true;
      Serial.printf("[wifi] mDNS: http://%s.local\n", DEVICE_NAME);
    }
  } else if (!isConnected && wasConnected) {
    Serial.println("[wifi] connection lost; a running gesture will still finish safely");
    lastAttempt = now;
  }
  if (!isConnected && now - lastAttempt > WIFI_RETRY_INTERVAL_MS) {
    lastAttempt = now;
    Serial.println("[wifi] retrying...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
#if WIFI_REDUCED_TX_POWER
    WiFi.setTxPower(WIFI_POWER_8_5dBm);
#endif
  }
  wasConnected = isConnected;
}

bool connected() { return WiFi.status() == WL_CONNECTED; }
int rssi() { return connected() ? WiFi.RSSI() : 0; }
}  // namespace wifi_manager
