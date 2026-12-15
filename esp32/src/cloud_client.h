// Outbound HTTPS/HTTP sync client for remote control via Vercel (or any cloud relay).
#pragma once
#include <stdint.h>

namespace cloud_client {
void begin();
void update(uint32_t now);
bool lastSyncOk();
}  // namespace cloud_client
