// HTTP API (protocol v1) + Wi-Fi Captive Portal routes.
#pragma once
#include <ArduinoJson.h>
#include "protocol.h"

namespace http_api {
void begin();
void update();  // call from loop()

// Shared strict command parser used by both LAN HTTP API and Cloud Sync client.
const char* parseCommand(const JsonDocument& doc, Command& cmd);
}  // namespace http_api
