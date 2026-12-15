// Non-blocking Wi-Fi station + SoftAP Captive Portal + NVS credential storage.
#pragma once
#include <Arduino.h>
#include <stdint.h>

namespace wifi_manager {
void begin();
void update(uint32_t now);
bool connected();
int rssi();

// Captive portal & NVS configuration
bool portalActive();
void startPortal();
void stopPortal();
void clearCredentials();
bool saveConfig(const String& ssid, const String& pass, const String& cloudUrl, const String& token);
void scheduleConnect(uint32_t delayMs = 800);

String currentSsid();
String cloudUrl();
String deviceToken();
String localIpString();
}  // namespace wifi_manager
