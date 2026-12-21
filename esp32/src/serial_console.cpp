#include "serial_console.h"

#include <Arduino.h>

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
      "                       (0=thumb:CH0 1=index:CH1 2=middle:CH2 3=ring:CH3 4=little:CH4)\n"
      "  relax                de-energise all servos (do this after `cal`)\n"
      "  pct <0-100>          move all 5 fingers to flexion percentage (0=open, 100=closed)\n"
      "  pose <t> <i> <m> <r> <l>  slow test move to percents (0-100), then back to rest\n"
      "  stop                 emergency stop\n"
      "  reset                clear emergency stop / error\n"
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

void execute(char* cmd) {
  const char* error = "";
  char* tok = strtok(cmd, " ");
  if (!tok) return;
  if (!strcmp(tok, "help")) return printHelp();
  if (!strcmp(tok, "status")) return printStatus();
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
