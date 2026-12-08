// Non-blocking Wi-Fi station management with periodic reconnect and mDNS.
#pragma once
#include <stdint.h>

namespace wifi_manager {
void begin();
void update(uint32_t now);
bool connected();
int rssi();
}  // namespace wifi_manager
