// Servo output abstraction: the rest of the firmware never touches the driver chip.
// Two implementations: PCA9685 over I2C, or direct ESP32 GPIO (ESP32Servo).
#pragma once
#include <stdint.h>
#include "config.h"

class ServoOutput {
 public:
  virtual ~ServoOutput() = default;
  virtual bool begin() = 0;  // false = driver not found / init failed
  virtual bool probeQuick() { return begin(); }
  const char* lastError() const { return lastError_; }

  // Flexion percent -> calibrated pulse, clamped to the actuator's hard limits.
  void writePercent(uint8_t actuator, float percent);
  // Raw pulse for calibration only; clamped to CAL_ABS_MIN_US..CAL_ABS_MAX_US.
  void writeRawMicroseconds(uint8_t actuator, uint16_t us);
  // Stop sending pulses: the servo goes limp (no holding torque, no current draw).
  void relaxAll();
  bool anyEnergized() const;

  static uint16_t percentToMicroseconds(uint8_t actuator, float percent);

 protected:
  virtual void writeMicroseconds(uint8_t actuator, uint16_t us) = 0;
  virtual void relax(uint8_t actuator) = 0;
  bool energized_[ACTUATOR_COUNT] = {};
  char lastError_[48] = "";
};

// Returns the implementation selected by SERVO_DRIVER in config.h.
ServoOutput* createServoOutput();
