#include "wifi_manager.h"

#include <DNSServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <WiFi.h>

#include "config.h"
#include "secrets.h"

#ifndef CLOUD_BASE_URL
#define CLOUD_BASE_URL ""
#endif
#ifndef WIFI_AP_PASSWORD
#error "Add WIFI_AP_PASSWORD (8-63 characters) to esp32/include/secrets.h - see secrets.example.h"
#endif

namespace wifi_manager {
namespace {
Preferences prefs;
DNSServer dnsServer;
const byte DNS_PORT = 53;

String cfgSsid;
String cfgPass;
String cfgCloudUrl;
String cfgToken;

bool wasConnected = false;
bool mdnsStarted = false;
bool apActive = false;
bool portalOpenedOnFail = false;
bool pendingConnect = false;
uint32_t pendingConnectAt = 0;
uint32_t lastAttempt = 0;
uint8_t connectAttempts = 0;
uint32_t apGraceUntil = 0;

String sanitizeUrl(String url) {
  url.trim();
  while (url.endsWith("/")) url.remove(url.length() - 1);
  return url;
}

void loadFromNvs() {
  prefs.begin("bionic_cfg", true);
  cfgSsid = prefs.getString("ssid", "");
  cfgPass = prefs.getString("pass", "");
  cfgCloudUrl = sanitizeUrl(prefs.getString("cloud_url", ""));
  cfgToken = prefs.getString("token", "");
  prefs.end();

  if (cfgSsid.isEmpty()) {
    cfgSsid = WIFI_SSID;
    cfgPass = WIFI_PASSWORD;
  }
  if (cfgCloudUrl.isEmpty()) cfgCloudUrl = sanitizeUrl(String(CLOUD_BASE_URL));
  if (cfgToken.isEmpty()) cfgToken = DEVICE_TOKEN;
}

void startStaConnect() {
  if (cfgSsid.isEmpty() || cfgSsid == "your-wifi-name") return;
  WiFi.setHostname(DEVICE_NAME);
  WiFi.setAutoReconnect(false);
  WiFi.begin(cfgSsid.c_str(), cfgPass.c_str());
#if WIFI_REDUCED_TX_POWER
  WiFi.setTxPower(WIFI_POWER_8_5dBm);  // workaround for some ESP32-C3 SuperMini boards
#endif
  lastAttempt = millis();
  connectAttempts++;
  Serial.printf("[wifi] attempt %u/%u to \"%s\"...\n", connectAttempts, WIFI_MAX_CONNECT_RETRIES, cfgSsid.c_str());
}
}  // namespace

void startPortal() {
  if (apActive) return;
  // The setup page can change Wi-Fi, cloud URL and device token, so the hotspot is
  // WPA2-protected and refuses to start with a missing or placeholder password.
  const size_t pwLen = strlen(WIFI_AP_PASSWORD);
  if (pwLen < 8 || pwLen > 63 || strcmp(WIFI_AP_PASSWORD, "change-me-setup") == 0) {
    Serial.println("[wifi] setup hotspot NOT started: set a real WIFI_AP_PASSWORD (8-63 chars) in secrets.h");
    return;
  }
  WiFi.mode(WIFI_AP_STA);
  if (!WiFi.softAP(WIFI_AP_SSID, WIFI_AP_PASSWORD)) {
    Serial.println("[wifi] setup hotspot failed to start");
    WiFi.mode(WIFI_STA);
    return;
  }
  delay(100);
  dnsServer.start(DNS_PORT, "*", WiFi.softAPIP());
  apActive = true;
  apGraceUntil = 0;
  Serial.printf("[wifi] Captive portal started: SSID \"%s\" -> http://%s/wifi\n",
                WIFI_AP_SSID, WiFi.softAPIP().toString().c_str());
}

void stopPortal() {
  if (!apActive) return;
  dnsServer.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  apActive = false;
  apGraceUntil = 0;
  Serial.println("[wifi] Captive portal stopped");
}

void clearCredentials() {
  prefs.begin("bionic_cfg", false);
  prefs.remove("ssid");
  prefs.remove("pass");
  prefs.end();
  cfgSsid = "";
  cfgPass = "";
  WiFi.disconnect(true);
  wasConnected = false;
  startPortal();
}

bool saveConfig(const String& ssid, const String& pass, const String& cloudUrl, const String& token) {
  String cleanSsid = ssid;
  cleanSsid.trim();
  if (cleanSsid.isEmpty() || cleanSsid.length() > 32 || pass.length() > 64) return false;
  String cleanUrl = sanitizeUrl(cloudUrl);
  if (cleanUrl.length() > 160) return false;
  String cleanToken = token;
  cleanToken.trim();
  if (cleanToken.length() > 64) return false;

  prefs.begin("bionic_cfg", false);
  prefs.putString("ssid", cleanSsid);
  prefs.putString("pass", pass);
  prefs.putString("cloud_url", cleanUrl);
  if (!cleanToken.isEmpty()) prefs.putString("token", cleanToken);
  prefs.end();

  cfgSsid = cleanSsid;
  cfgPass = pass;
  cfgCloudUrl = cleanUrl;
  if (!cleanToken.isEmpty()) cfgToken = cleanToken;
  return true;
}

void scheduleConnect(uint32_t delayMs) {
  pendingConnect = true;
  pendingConnectAt = millis() + delayMs;
}

void begin() {
  WiFi.persistent(false);  // Ignore legacy SDK NVS Wi-Fi credentials; manage credentials solely via bionic_cfg
  loadFromNvs();
  connectAttempts = 0;
  portalOpenedOnFail = false;
  if (cfgSsid.isEmpty() || cfgSsid == "your-wifi-name") {
    WiFi.disconnect(true, true);
    startPortal();
    return;
  }
  WiFi.mode(WIFI_STA);
  startStaConnect();
}

void update(uint32_t now) {
  if (apActive) dnsServer.processNextRequest();

  if (pendingConnect && (int32_t)(now - pendingConnectAt) >= 0) {
    pendingConnect = false;
    wasConnected = false;
    connectAttempts = 0;
    portalOpenedOnFail = false;
    WiFi.disconnect(false);
    startStaConnect();
  }

  bool isConnected = WiFi.status() == WL_CONNECTED;
  if (isConnected && !wasConnected) {
    connectAttempts = 0;
    portalOpenedOnFail = false;
    Serial.printf("[wifi] connected, IP %s, RSSI %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
    if (!mdnsStarted && MDNS.begin(DEVICE_NAME)) {
      MDNS.addService("http", "tcp", 80);
      mdnsStarted = true;
      Serial.printf("[wifi] mDNS: http://%s.local\n", DEVICE_NAME);
    }
    if (apActive) {
      // Keep the portal AP briefly so the phone receives the STA IP + redirects cleanly, then close AP.
      apGraceUntil = now + 10000;
    }
  } else if (!isConnected && wasConnected) {
    Serial.println("[wifi] connection lost; a running gesture will still finish safely");
    connectAttempts = 0;
    lastAttempt = now;
  }

  if (apActive && isConnected && apGraceUntil != 0 && (int32_t)(now - apGraceUntil) >= 0) {
    stopPortal();
  }

  const bool hasValidSsid = !cfgSsid.isEmpty() && cfgSsid != "your-wifi-name";
  if (!isConnected && hasValidSsid && !pendingConnect && now - lastAttempt >= WIFI_RETRY_INTERVAL_MS) {
    if (connectAttempts < WIFI_MAX_CONNECT_RETRIES) {
      WiFi.disconnect(false);
      startStaConnect();
    } else if (!apActive && !portalOpenedOnFail) {
      portalOpenedOnFail = true;
      Serial.println("[wifi] 3 connection attempts failed -> opening Captive Portal");
      startPortal();
    } else if (apActive) {
      // Keep periodically retrying saved STA in background if user hasn't reconfigured yet.
      lastAttempt = now;
      WiFi.begin(cfgSsid.c_str(), cfgPass.c_str());
    }
  }
  wasConnected = isConnected;
}

bool connected() { return WiFi.status() == WL_CONNECTED; }
int rssi() { return connected() ? WiFi.RSSI() : 0; }
bool portalActive() { return apActive; }
String currentSsid() { return cfgSsid; }
String cloudUrl() { return cfgCloudUrl; }
String deviceToken() { return cfgToken; }
String localIpString() { return connected() ? WiFi.localIP().toString() : String(""); }
}  // namespace wifi_manager
