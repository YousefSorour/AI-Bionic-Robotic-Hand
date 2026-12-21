// The single owner of device state. Every public method is thread-safe: the
// control task (motion + e-stop button) and the network/serial code in loop()
// both call in, serialised by one FreeRTOS mutex.
#pragma once
#include <Arduino.h>
#include <freertos/FreeRTOS.h>
#include <freertos/semphr.h>

#include "command_validator.h"
#include "motion_controller.h"
#include "protocol.h"

struct CommandRecord {
  char id[COMMAND_ID_MAX + 1];
  CommandState state;
  char error[24];
  bool used;
};

enum class SubmitOutcome : uint8_t { Accepted, Duplicate, Busy, EstopActive, NotReady, Invalid };

struct SubmitResult {
  SubmitOutcome outcome;
  CommandRecord record;  // valid for Accepted / Duplicate
  char error[48];        // for Invalid / NotReady (copied: no pointer into shared state)
};

struct HealthSnapshot {
  DeviceState state;
  char current_id[COMMAND_ID_MAX + 1];
  bool calibrated;
  bool driver_ok;
  bool energized;
  uint8_t pose[ACTUATOR_COUNT];
  char last_error[48];
};

class HandController {
 public:
  bool begin(ServoOutput* out);  // false if the servo driver failed to initialise

  SubmitResult submit(const Command& cmd);
  bool findCommand(const char* id, CommandRecord& out);
  uint8_t copyHistory(CommandRecord* out, uint8_t maxOut);
  void emergencyStop(const char* reason);
  bool reset();  // clears ESTOP/ERROR latch; returns false if the driver is broken
  HealthSnapshot snapshot();

  // Called by the control task every CONTROL_PERIOD_MS. Reads millis() itself, under the
  // lock, so it can never see a timestamp older than one stored by submit().
  void tick();

  // --- serial calibration console (bench use, USB-connected) ---
  bool calibrateRaw(uint8_t actuator, uint16_t us, const char** error);
  bool testPose(const uint8_t pose[ACTUATOR_COUNT], const char** error);
  void relax();

 private:
  struct Lock {
    explicit Lock(SemaphoreHandle_t m) : m_(m) { xSemaphoreTake(m_, portMAX_DELAY); }
    ~Lock() { xSemaphoreGive(m_); }
    SemaphoreHandle_t m_;
  };

  CommandRecord* findLocked(const char* id);
  bool atRestLocked();
  CommandRecord* recordLocked(const char* id, CommandState state, const char* error = "");
  void setStateLocked(const char* id, CommandState state, const char* error = "");
  bool startLocked(const Command& cmd, uint32_t now, const char** error);

  SemaphoreHandle_t mutex_ = nullptr;
  MotionController motion_;
  DeviceState state_ = DeviceState::Idle;
  bool driverOk_ = false;
  char currentId_[COMMAND_ID_MAX + 1] = "";
  uint32_t execStart_ = 0;
  uint32_t execBudgetMs_ = 0;
  uint32_t idleSince_ = 0;
  uint32_t lastDriverProbeAt_ = 0;
  bool calibrating_ = false;  // raw pulse applied; motion pose unknown
  char lastError_[48] = "";
  CommandRecord history_[COMMAND_HISTORY_SIZE] = {};
  uint8_t historyNext_ = 0;
};

extern HandController hand;
