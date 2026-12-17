// Copy this file to secrets.h (git-ignored) and fill in real values.
// NEVER commit secrets.h.
#pragma once

#define WIFI_SSID     "your-wifi-name"
#define WIFI_PASSWORD "your-wifi-password"

// Must equal DEVICE_TOKEN in the repo-root .env / Vercel env vars. Use a long random string.
#define DEVICE_TOKEN  "change-me-too"

// WPA2 password of the "BionicHand-Setup" Wi-Fi setup hotspot (8-63 characters).
// The setup page can change Wi-Fi, cloud URL and token, so it must not be open.
#define WIFI_AP_PASSWORD "change-me-setup"

// Optional Vercel app URL (e.g. "https://your-hand.vercel.app"). Can also be set via the Wi-Fi Captive Portal.
#define CLOUD_BASE_URL ""
