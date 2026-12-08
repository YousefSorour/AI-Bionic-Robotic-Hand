// HTTP API (protocol v1) - see docs/COMMUNICATION_PROTOCOL.md.
#pragma once

namespace http_api {
void begin();
void update();  // call from loop()
}  // namespace http_api
