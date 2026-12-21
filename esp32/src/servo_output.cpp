#include "servo_output.h"

#include <Arduino.h>
#include <Wire.h>

#if SERVO_DRIVER == SERVO_DRIVER_PCA9685
#include <Adafruit_PWMServoDriver.h>
#elif SERVO_DRIVER == SERVO_DRIVER_GPIO
#include <ESP32Servo.h>
#else
#error "SERVO_DRIVER must be SERVO_DRIVER_PCA9685 or SERVO_DRIVER_GPIO"
#endif

// ------------------------------------------------------------------ common
uint16_t ServoOutput::percentToMicroseconds(uint8_t actuator, float percent) {
  const ActuatorConfig& c = ACTUATORS[actuator];
  if (percent < 0) percent = 0;
  if (percent > 100) percent = 100;
  float us = c.open_us + ((float)c.closed_us - (float)c.open_us) * percent / 100.0f;
  if (us < c.min_us) us = c.min_us;  // hard limits always win over calibration
  if (us > c.max_us) us = c.max_us;
  return (uint16_t)(us + 0.5f);
}

void ServoOutput::writePercent(uint8_t actuator, float percent) {
  if (actuator >= ACTUATOR_COUNT) return;
  writeMicroseconds(actuator, percentToMicroseconds(actuator, percent));
  energized_[actuator] = true;
}

void ServoOutput::writeRawMicroseconds(uint8_t actuator, uint16_t us) {
  if (actuator >= ACTUATOR_COUNT) return;
  if (us < CAL_ABS_MIN_US) us = CAL_ABS_MIN_US;
  if (us > CAL_ABS_MAX_US) us = CAL_ABS_MAX_US;
  writeMicroseconds(actuator, us);
  energized_[actuator] = true;
}

void ServoOutput::relaxAll() {
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) {
    relax(a);
    energized_[a] = false;
  }
}

bool ServoOutput::anyEnergized() const {
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++)
    if (energized_[a]) return true;
  return false;
}

// ----------------------------------------------------------------- PCA9685
#if SERVO_DRIVER == SERVO_DRIVER_PCA9685
class Pca9685Output : public ServoOutput {
 public:
  bool begin() override {
    if (wireStarted_) {
      Wire.end();
    }
    Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
    wireStarted_ = true;
    // Allow external buck converter / PCA9685 logic rail up to ~600ms to settle on cold boot.
    uint8_t err = 1;
    for (uint8_t attempt = 0; attempt < 5; attempt++) {
      Wire.beginTransmission(PCA9685_I2C_ADDR);
      err = Wire.endTransmission();
      if (err == 0) break;
      delay(120);
    }
    if (err != 0) {
      Serial.printf("[servo] PCA9685 not found at 0x%02X (check SDA=%d, SCL=%d, VCC=3.3V, GND wiring)\n",
                    PCA9685_I2C_ADDR, I2C_SDA_PIN, I2C_SCL_PIN);
      return false;
    }
    pwm_.begin();
    pwm_.setPWMFreq(SERVO_PWM_HZ);
    delay(10);
    initialized_ = true;
    return true;
  }

 protected:
  void writeMicroseconds(uint8_t actuator, uint16_t us) override {
    if (!initialized_) return;
    // Match the calibrated Arduino Uno driver directly: convert microseconds to
    // 12-bit PCA9685 ticks (SERVOMIN 120 .. SERVOMAX 600 at 50 Hz) via setPWM().
    uint16_t ticks = (uint16_t)(((long)us * 4096L + 10000L) / 20000L);
    pwm_.setPWM(ACTUATORS[actuator].output, 0, ticks);
  }
  void relax(uint8_t actuator) override {
    if (!initialized_) return;
    pwm_.setPWM(ACTUATORS[actuator].output, 0, 4096);  // "full off" bit: no pulses at all
  }

 private:
  Adafruit_PWMServoDriver pwm_{PCA9685_I2C_ADDR, Wire};
  bool initialized_ = false;
  bool wireStarted_ = false;
};

ServoOutput* createServoOutput() { return new Pca9685Output(); }

// -------------------------------------------------------------------- GPIO
#elif SERVO_DRIVER == SERVO_DRIVER_GPIO
class GpioOutput : public ServoOutput {
 public:
  bool begin() override {
    ESP32PWM::allocateTimer(0);
    ESP32PWM::allocateTimer(1);
    ESP32PWM::allocateTimer(2);
    ESP32PWM::allocateTimer(3);
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) servos_[a].setPeriodHertz(SERVO_PWM_HZ);
    return true;
  }

 protected:
  void writeMicroseconds(uint8_t actuator, uint16_t us) override {
    Servo& s = servos_[actuator];
    if (!s.attached()) s.attach(ACTUATORS[actuator].output, CAL_ABS_MIN_US, CAL_ABS_MAX_US);
    s.writeMicroseconds(us);
  }
  void relax(uint8_t actuator) override {
    if (servos_[actuator].attached()) servos_[actuator].detach();
  }

 private:
  Servo servos_[ACTUATOR_COUNT];
};

ServoOutput* createServoOutput() { return new GpioOutput(); }
#endif
