#include "serial_console.h"

#include <Arduino.h>
#include <Wire.h>

#include "cloud_client.h"
#include "hand_controller.h"
#include "wifi_manager.h"

namespace serial_console {
namespace {
char line[64];
uint8_t len = 0;

void printHelp() {
  Serial.println(F(
      "Commands:\n"
      "  help                 this text\n"
      "  status               device state, pose, Wi-Fi\n"
      "  cal <a> <us>         CALIBRATION: send raw pulse <us> (500-3000) to actuator <a>\n"
      "                       (0=thumb:CH2 1=index:CH1 2=middle:CH3 3=ring:CH4 4=little:CH0)\n"
      "  relax                de-energise all servos (do this after `cal`)\n"
      "  pct <0-100>          move all 5 fingers to flexion percentage (0=open, 100=closed)\n"
      "  pose <t> <i> <m> <r> <l>  slow test move to percents (0-100), then back to rest\n"
      "  stop                 emergency stop\n"
      "  reset                clear emergency stop / error\n"
      "  i2cscan              scan safe GPIOs for pull-ups & PCA9685 SDA/SCL pins\n"
      "  wifi                 show Wi-Fi / portal / cloud URL status\n"
      "  wifi portal          open the Wi-Fi Captive Portal (BionicHand-Setup)\n"
      "  wifi clear           erase saved Wi-Fi credentials and open portal\n"
      "Calibration tip: change <us> in steps of 50, then 10. Stop BEFORE the mechanism\n"
      "binds or the servo buzzes; write the values into ACTUATORS[] in config.h."));
}

void printStatus() {
  HealthSnapshot s = hand.snapshot();
  Serial.printf("state=%s calibrated=%d driver_ok=%d energized=%d pose=[", toString(s.state), s.calibrated,
                s.driver_ok, s.energized);
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) Serial.printf(a ? ",%u" : "%u", s.pose[a]);
  Serial.printf("] wifi=%s rssi=%d last_error=%s\n", wifi_manager::connected() ? "up" : "down",
                wifi_manager::rssi(), s.last_error);
}

void runI2cScan() {
  if (hand.snapshot().state == DeviceState::Executing) {
    Serial.println("refused: hand executing");
    return;
  }
#if defined(CONFIG_IDF_TARGET_ESP32C3)
  static const uint8_t pins[] = {0, 1, 3, 4, 5, 6, 7, 10};
#else
  static const uint8_t pins[] = {4, 5, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33};
#endif
  const size_t n = sizeof(pins) / sizeof(pins[0]);

  Wire.end();
  Serial.print("[i2cscan] pull-ups detected (HIGH with INPUT_PULLDOWN): ");
  uint8_t pullCount = 0;
  for (size_t i = 0; i < n; i++) {
    pinMode(pins[i], INPUT_PULLDOWN);
    delay(2);
    if (digitalRead(pins[i]) == HIGH) {
      Serial.printf("%sGPIO %u", pullCount ? ", " : "", pins[i]);
      pullCount++;
    }
    pinMode(pins[i], INPUT);
  }
  if (!pullCount) Serial.print("NONE");
  Serial.println();

  Serial.println("[i2cscan] scanning all safe (SDA, SCL) pairs for 0x40 / 0x70...");
  uint16_t found = 0;
  for (size_t si = 0; si < n; si++) {
    for (size_t ci = 0; ci < n; ci++) {
      if (si == ci) continue;
      const uint8_t sda = pins[si];
      const uint8_t scl = pins[ci];
      Wire.begin(sda, scl);
      Wire.setTimeOut(15);
      for (uint8_t addr : {uint8_t(PCA9685_I2C_ADDR), uint8_t(0x70)}) {
        Wire.beginTransmission(addr);
        if (Wire.endTransmission() == 0) {
          Serial.printf("[i2cscan] FOUND 0x%02X on SDA=GPIO %u, SCL=GPIO %u\n", addr, sda, scl);
          found++;
        }
      }
      Wire.end();
      yield();
    }
  }
  if (!found) {
    Serial.println("[i2cscan] no I2C device responded at 0x40 or 0x70 on any safe GPIO pair.");
  }
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
}

void execute(char* cmd) {
  const char* error = "";
  char* tok = strtok(cmd, " ");
  if (!tok) return;
  if (!strcmp(tok, "help")) return printHelp();
  if (!strcmp(tok, "status")) return printStatus();
  if (!strcmp(tok, "i2cscan")) return runI2cScan();
  if (!strcmp(tok, "stop")) return hand.emergencyStop("serial");
  if (!strcmp(tok, "reset")) {
    Serial.println(hand.reset() ? "ok" : "reset failed: driver not found");
    return;
  }
  if (!strcmp(tok, "relax")) {
    hand.relax();
    Serial.println("ok, relaxed");
    return;
  }
  if (!strcmp(tok, "cal")) {
    char* a = strtok(nullptr, " ");
    char* us = strtok(nullptr, " ");
    if (!a || !us) return (void)Serial.println("usage: cal <actuator 0-4> <microseconds>");
    long ai = atol(a), usi = atol(us);
    if (ai < 0 || ai >= ACTUATOR_COUNT || usi < CAL_ABS_MIN_US || usi > CAL_ABS_MAX_US)
      return (void)Serial.printf("out of range (actuator 0-%d, us %d-%d)\n", ACTUATOR_COUNT - 1, CAL_ABS_MIN_US,
                                 CAL_ABS_MAX_US);
    if (hand.calibrateRaw((uint8_t)ai, (uint16_t)usi, &error))
      Serial.printf("%s <- %ld us\n", ACTUATORS[ai].name, usi);
    else
      Serial.printf("refused: %s\n", error);
    return;
  }
  if (!strcmp(tok, "pct")) {
    char* v = strtok(nullptr, " ");
    long p = v ? atol(v) : -1;
    if (!v || p < 0 || p > 100) return (void)Serial.println("usage: pct <0-100>");
    uint8_t pose[ACTUATOR_COUNT];
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) pose[a] = (uint8_t)p;
    if (hand.testPose(pose, &error)) Serial.printf("Hand Position: %ld%%\n", p);
    else Serial.printf("refused: %s\n", error);
    return;
  }
  if (!strcmp(tok, "pose")) {
    uint8_t pose[ACTUATOR_COUNT];
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) {
      char* v = strtok(nullptr, " ");
      long p = v ? atol(v) : -1;
      if (p < 0 || p > 100) return (void)Serial.println("usage: pose <thumb%> <index%> <middle%> <ring%> <little%>");
      pose[a] = (uint8_t)p;
    }
    if (hand.testPose(pose, &error)) Serial.println("moving...");
    else Serial.printf("refused: %s\n", error);
    return;
  }
  if (!strcmp(tok, "wifi")) {
    char* sub = strtok(nullptr, " ");
    if (!sub) {
      Serial.printf("ssid=\"%s\" connected=%d ip=%s portal=%d cloud_url=\"%s\" cloud_ok=%d\n",
                    wifi_manager::currentSsid().c_str(), wifi_manager::connected(),
                    wifi_manager::localIpString().c_str(), wifi_manager::portalActive(),
                    wifi_manager::cloudUrl().c_str(), cloud_client::lastSyncOk());
      return;
    }
    if (!strcmp(sub, "portal")) {
      wifi_manager::startPortal();
      return;
    }
    if (!strcmp(sub, "clear")) {
      wifi_manager::clearCredentials();
      Serial.println("Wi-Fi credentials cleared; portal started.");
      return;
    }
    Serial.println("usage: wifi [portal|clear]");
    return;
  }
  Serial.println("unknown command (type `help`)");
}
}  // namespace

void update() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      line[len] = '\0';
      if (len) execute(line);
      len = 0;
    } else if (len < sizeof(line) - 1) {
      line[len++] = c;
    }
  }
}
}  // namespace serial_console
