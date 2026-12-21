// AI Bionic Hand - ESP32 firmware entry point.
//
// Two execution contexts:
//   * control task (core 1, priority 2, 100 Hz): motion interpolation, e-stop button,
//     execution watchdog. Never blocks on the network.
//   * Arduino loop():  Wi-Fi upkeep, HTTP API, serial console. May block briefly.
// Shared state lives only in HandController, protected by a mutex.

#include <Arduino.h>

#include "cloud_client.h"
#include "config.h"
#include "hand_controller.h"
#include "http_api.h"
#include "serial_console.h"
#include "servo_output.h"
#include "wifi_manager.h"

#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Missing esp32/include/secrets.h - copy secrets.example.h to secrets.h and fill it in."
#endif

static volatile bool pendingPortalReset = false;

static void controlTask(void*) {
  TickType_t lastWake = xTaskGetTickCount();
  bool stable = false;  // debounced button state (true = pressed)
  bool raw = false;
  bool portalLongPressSent = false;
  uint32_t rawChangedAt = 0;
  for (;;) {
    uint32_t now = millis();

    // E-stop button: active LOW. Short press triggers e-stop; holding >= 3s requests Wi-Fi portal reset.
    bool reading = digitalRead(ESTOP_BUTTON_PIN) == LOW;
    if (reading != raw) {
      raw = reading;
      rawChangedAt = now;
      if (!raw) portalLongPressSent = false;
    } else if (raw != stable && now - rawChangedAt >= ESTOP_DEBOUNCE_MS) {
      stable = raw;
      if (stable) hand.emergencyStop("button");
    } else if (stable && !portalLongPressSent && now - rawChangedAt >= 3000) {
      portalLongPressSent = true;
      pendingPortalReset = true;
    }

    hand.tick();

#if STATUS_LED_PIN >= 0
    HealthSnapshot s = hand.snapshot();
    bool led = s.state == DeviceState::Executing                          ? true
               : (s.state == DeviceState::Estop || s.state == DeviceState::Error) ? ((now / 150) % 2)
               : wifi_manager::connected()                                ? ((now / 1000) % 10 == 0)
                                                                          : ((now / 500) % 2);
    digitalWrite(STATUS_LED_PIN, led != (bool)STATUS_LED_ACTIVE_LOW);
#endif
    vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(CONTROL_PERIOD_MS));
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.printf("\n=== %s firmware %s (protocol v%d) ===\n", DEVICE_NAME, FW_VERSION, PROTOCOL_VERSION);
  pinMode(ESTOP_BUTTON_PIN, INPUT_PULLUP);
#if STATUS_LED_PIN >= 0
  pinMode(STATUS_LED_PIN, OUTPUT);
#endif

  if (!hand.begin(createServoOutput())) {
    Serial.println("[boot] SERVO DRIVER NOT READY - commands will be refused until fixed and reset");
  }
  if (!HAND_CALIBRATED) {
    Serial.println("[boot] HAND_CALIBRATED=0: network gestures are refused. Calibrate via serial (`help`).");
  }

  wifi_manager::begin();
  http_api::begin();
  cloud_client::begin();
#if portNUM_PROCESSORS > 1
  // Dual-core ESP32: keep motion control on the application core.
  xTaskCreatePinnedToCore(controlTask, "control", 4096, nullptr, 2, nullptr, 1);
#else
  // Single-core chips (ESP32-C3): there is no core 1. Priority 2 > loop() (1), so motion
  // control still preempts network handling.
  xTaskCreate(controlTask, "control", 4096, nullptr, 2, nullptr);
#endif
  Serial.println("[boot] ready. Type `help` for the calibration console.");
}

void loop() {
  uint32_t now = millis();
  if (pendingPortalReset) {
    pendingPortalReset = false;
    wifi_manager::clearCredentials();
  }
  wifi_manager::update(now);
  http_api::update();
  cloud_client::update(now);
  serial_console::update();
  delay(2);  // yield to lower-priority tasks
}
