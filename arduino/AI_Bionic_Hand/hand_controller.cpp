#include "hand_controller.h"

#include <string.h>

HandController hand;

static void copyStr(char* dst, const char* src, size_t cap) {
  strncpy(dst, src ? src : "", cap - 1);
  dst[cap - 1] = '\0';
}

// Placeholder config.h ships with open_us == closed_us == 1500. Treating that as
// calibrated would "move" every finger to the same centre pulse. Real calibration
// must put two different, in-range pulse widths in ACTUATORS[].
static bool calibrationPulsesValid() {
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) {
    const ActuatorConfig& c = ACTUATORS[a];
    if (c.min_us >= c.max_us) return false;
    if (c.open_us < c.min_us || c.open_us > c.max_us) return false;
    if (c.closed_us < c.min_us || c.closed_us > c.max_us) return false;
    if (c.open_us == c.closed_us) return false;
  }
  return true;
}

bool HandController::begin(ServoOutput* out) {
  mutex_ = xSemaphoreCreateMutex();
  driverOk_ = out->begin();
  motion_.begin(out);
  idleSince_ = millis();
  if (driverOk_) {
    out->relaxAll();  // never move at power-on: servos stay limp until the first command
  } else {
    state_ = DeviceState::Error;
    const char* diag = out->lastError();
    copyStr(lastError_, (diag && diag[0]) ? diag : "driver_not_found", sizeof(lastError_));
  }
  return driverOk_;
}

// ---------------------------------------------------------------- history
CommandRecord* HandController::findLocked(const char* id) {
  for (auto& r : history_)
    if (r.used && strcmp(r.id, id) == 0) return &r;
  return nullptr;
}

CommandRecord* HandController::recordLocked(const char* id, CommandState state, const char* error) {
  CommandRecord& r = history_[historyNext_];
  historyNext_ = (historyNext_ + 1) % COMMAND_HISTORY_SIZE;  // overwrite the oldest
  copyStr(r.id, id, sizeof(r.id));
  copyStr(r.error, error, sizeof(r.error));
  r.state = state;
  r.used = true;
  return &r;
}

void HandController::setStateLocked(const char* id, CommandState state, const char* error) {
  if (CommandRecord* r = findLocked(id)) {
    r->state = state;
    copyStr(r->error, error, sizeof(r->error));
  }
}

// --------------------------------------------------------------- commands
bool HandController::startLocked(const Command& cmd, uint32_t now, const char** error) {
  if (calibrating_) {  // a raw pulse is applied, so the real finger position is unknown
    *error = "calibration_active";
    return false;
  }
  uint8_t pose[ACTUATOR_COUNT];
  motion_.currentPose(pose);
  if (!motion_.output()->anyEnergized()) memcpy(pose, REST_POSE, sizeof(pose));
  ValidationError v = validateFrames(cmd.frames, cmd.frame_count, pose);
  if (v != ValidationError::None) {
    *error = toString(v);
    return false;
  }
  motion_.start(cmd, now);
  state_ = DeviceState::Executing;
  execStart_ = now;
  execBudgetMs_ = plannedDurationMs(cmd) + EXEC_WATCHDOG_MARGIN_MS;
  return true;
}

SubmitResult HandController::submit(const Command& cmd) {
  Lock lock(mutex_);
  SubmitResult res{};
  if (CommandRecord* existing = findLocked(cmd.id)) {  // duplicate: report, never re-run
    res.outcome = SubmitOutcome::Duplicate;
    res.record = *existing;
    return res;
  }
  if (state_ == DeviceState::Estop) { res.outcome = SubmitOutcome::EstopActive; return res; }
  if (state_ == DeviceState::Executing) { res.outcome = SubmitOutcome::Busy; return res; }
  if (state_ == DeviceState::Error) { res.outcome = SubmitOutcome::NotReady; copyStr(res.error, lastError_, sizeof(res.error)); return res; }
  if (!HAND_CALIBRATED || !calibrationPulsesValid()) {
    res.outcome = SubmitOutcome::NotReady;
    copyStr(res.error, "not_calibrated", sizeof(res.error));
    return res;
  }
  // Only relax-at-rest is safe with open-loop servos, so every gesture must end at rest.
  if (!cmd.return_to_rest) { res.outcome = SubmitOutcome::Invalid; copyStr(res.error, "return_to_rest_required", sizeof(res.error)); return res; }

  const char* error = nullptr;
  if (!startLocked(cmd, millis(), &error)) {
    res.outcome = SubmitOutcome::Invalid;
    copyStr(res.error, error, sizeof(res.error));
    return res;
  }
  copyStr(currentId_, cmd.id, sizeof(currentId_));
  res.outcome = SubmitOutcome::Accepted;
  res.record = *recordLocked(cmd.id, CommandState::Executing);
  res.record.state = CommandState::Accepted;  // reported as accepted, already executing
  Serial.printf("[hand] executing %s (%s), %u frames\n", cmd.id, cmd.gesture_id, cmd.frame_count);
  return res;
}

bool HandController::findCommand(const char* id, CommandRecord& out) {
  Lock lock(mutex_);
  if (CommandRecord* r = findLocked(id)) { out = *r; return true; }
  return false;
}

uint8_t HandController::copyHistory(CommandRecord* out, uint8_t maxOut) {
  Lock lock(mutex_);
  uint8_t n = 0;
  for (uint8_t i = 0; i < COMMAND_HISTORY_SIZE && n < maxOut; i++) {
    // Walk newest-first starting just before historyNext_.
    uint8_t idx = (uint8_t)((historyNext_ + COMMAND_HISTORY_SIZE - 1 - i) % COMMAND_HISTORY_SIZE);
    if (history_[idx].used) out[n++] = history_[idx];
  }
  return n;
}

void HandController::emergencyStop(const char* reason) {
  Lock lock(mutex_);
  motion_.abortAndRelax();
  calibrating_ = false;
  if (state_ == DeviceState::Executing) setStateLocked(currentId_, CommandState::Aborted, "estop");
  currentId_[0] = '\0';
  if (state_ != DeviceState::Error) state_ = DeviceState::Estop;
  copyStr(lastError_, reason, sizeof(lastError_));
  Serial.printf("[hand] EMERGENCY STOP (%s) - servos de-energised\n", reason);
}

bool HandController::reset() {
  Lock lock(mutex_);
  if (!driverOk_) {
    driverOk_ = motion_.output()->begin();
    if (!driverOk_) {
      const char* diag = motion_.output()->lastError();
      copyStr(lastError_, (diag && diag[0]) ? diag : "driver_not_found", sizeof(lastError_));
      return false;
    }
  }
  if (state_ == DeviceState::Estop || state_ == DeviceState::Error) {
    motion_.output()->relaxAll();  // next command re-energises from the rest pose
    state_ = DeviceState::Idle;
    lastError_[0] = '\0';
    idleSince_ = millis();
    Serial.println("[hand] reset -> idle");
  }
  return true;
}

HealthSnapshot HandController::snapshot() {
  Lock lock(mutex_);
  HealthSnapshot s{};
  s.state = state_;
  copyStr(s.current_id, currentId_, sizeof(s.current_id));
  s.calibrated = HAND_CALIBRATED && calibrationPulsesValid();
  s.driver_ok = driverOk_;
  s.energized = motion_.output()->anyEnergized();
  motion_.currentPose(s.pose);
  copyStr(s.last_error, lastError_, sizeof(s.last_error));
  return s;
}

bool HandController::atRestLocked() {
  uint8_t pose[ACTUATOR_COUNT];
  motion_.currentPose(pose);
  return memcmp(pose, REST_POSE, sizeof(pose)) == 0;
}

// ------------------------------------------------------------- control tick
void HandController::tick() {
  Lock lock(mutex_);
  const uint32_t now = millis();
  if (state_ == DeviceState::Executing) {
    if (motion_.update(now)) {
      setStateLocked(currentId_, CommandState::Completed);
      Serial.printf("[hand] completed %s\n", currentId_);
      currentId_[0] = '\0';
      state_ = DeviceState::Idle;
      idleSince_ = now;
    } else if (now - execStart_ > execBudgetMs_) {
      // Should never happen; if it does, something is wrong - fail safe and latch.
      motion_.abortAndRelax();
      setStateLocked(currentId_, CommandState::Failed, "watchdog");
      currentId_[0] = '\0';
      state_ = DeviceState::Error;
      copyStr(lastError_, "exec_watchdog", sizeof(lastError_));
      Serial.println("[hand] execution watchdog tripped - servos de-energised");
    }
  } else if (state_ == DeviceState::Idle && RELAX_WHEN_IDLE && !calibrating_ && motion_.output()->anyEnergized() &&
             now - idleSince_ > IDLE_RELAX_MS && atRestLocked()) {
    motion_.output()->relaxAll();
  } else if (state_ == DeviceState::Error && !driverOk_ && strcmp(lastError_, "exec_watchdog") != 0 &&
             now - lastDriverProbeAt_ >= 1500) {
    lastDriverProbeAt_ = now;
    if (motion_.output()->probeQuick()) {
      driverOk_ = true;
      motion_.output()->relaxAll();
      state_ = DeviceState::Idle;
      lastError_[0] = '\0';
      idleSince_ = now;
      Serial.println("[hand] PCA9685 detected -> auto-recovered to idle");
    } else {
      const char* diag = motion_.output()->lastError();
      if (diag && diag[0]) copyStr(lastError_, diag, sizeof(lastError_));
    }
  }
}

// ------------------------------------------------------- calibration console
bool HandController::calibrateRaw(uint8_t actuator, uint16_t us, const char** error) {
  Lock lock(mutex_);
  if (!driverOk_) { *error = "driver_not_found"; return false; }
  if (state_ != DeviceState::Idle) { *error = "device not idle (stop/reset first)"; return false; }
  if (actuator >= ACTUATOR_COUNT) { *error = "bad actuator index"; return false; }
  motion_.output()->writeRawMicroseconds(actuator, us);
  calibrating_ = true;  // hold the pulse (no idle relax) until `relax`
  return true;
}

bool HandController::testPose(const uint8_t pose[ACTUATOR_COUNT], const char** error) {
  Lock lock(mutex_);
  if (state_ != DeviceState::Idle) { *error = "device not idle"; return false; }
  if (!calibrationPulsesValid()) {
    *error = "open_us equals closed_us; use `cal`, then edit ACTUATORS[] in config.h";
    return false;
  }
  Command cmd{};
  snprintf(cmd.id, sizeof(cmd.id), "serial-%lu", (unsigned long)millis());
  copyStr(cmd.gesture_id, "SERIAL_TEST", sizeof(cmd.gesture_id));
  memcpy(cmd.frames[0].p, pose, ACTUATOR_COUNT);
  cmd.frames[0].move_ms = 1500;  // slow on purpose
  cmd.frames[0].hold_ms = 3000;
  cmd.frame_count = 1;
  cmd.return_to_rest = true;
  if (!startLocked(cmd, millis(), error)) return false;
  copyStr(currentId_, cmd.id, sizeof(currentId_));
  recordLocked(cmd.id, CommandState::Executing);
  return true;
}

void HandController::relax() {
  Lock lock(mutex_);
  if (!driverOk_ || state_ == DeviceState::Executing) return;
  motion_.output()->relaxAll();
  calibrating_ = false;
}
