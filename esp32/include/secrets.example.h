// Copy this file to secrets.h (git-ignored) and fill in real values.
// NEVER commit secrets.h.
#pragma once

#define WIFI_SSID     "your-wifi-name"
#define WIFI_PASSWORD "your-wifi-password"

// Must equal DEVICE_TOKEN in the repo-root .env / Vercel env vars. Use a long random string.
#define DEVICE_TOKEN  "change-me-too"

// Optional Vercel app URL (e.g. "https://your-hand.vercel.app"). Can also be set via the Wi-Fi Captive Portal.
#define CLOUD_BASE_URL ""
