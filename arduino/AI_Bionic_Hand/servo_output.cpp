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
  bool begin() override { return initBusAndProbe(5, true); }
  bool probeQuick() override { return initBusAndProbe(1, false); }

 private:
  bool initBusAndProbe(uint8_t attempts, bool logFailure) {
    lastError_[0] = '\0';
    if (wireStarted_) {
      Wire.end();
      wireStarted_ = false;
    }

    // Briefly apply internal pull-downs before Wire.begin() to detect whether
    // the PCA9685 module's external pull-ups (tied to 3.3V VCC) are reaching
    // SDA and SCL, helping pinpoint a disconnected wire or missing power.
    pinMode(I2C_SDA_PIN, INPUT_PULLDOWN);
    pinMode(I2C_SCL_PIN, INPUT_PULLDOWN);
    delay(2);
    const bool sdaPullUp = (digitalRead(I2C_SDA_PIN) == HIGH);
    const bool sclPullUp = (digitalRead(I2C_SCL_PIN) == HIGH);
    pinMode(I2C_SDA_PIN, INPUT);
    pinMode(I2C_SCL_PIN, INPUT);

    Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
    Wire.setTimeOut(15);
    wireStarted_ = true;
    uint8_t err = 1;
    for (uint8_t attempt = 0; attempt < attempts; attempt++) {
      Wire.beginTransmission(PCA9685_I2C_ADDR);
      err = Wire.endTransmission();
      if (err == 0) break;
      if (attempt + 1 < attempts) delay(120);
    }
    if (err != 0) {
      uint8_t foundAddr = 0;
      for (uint8_t addr = 0x08; addr <= 0x77; addr++) {
        if (addr == PCA9685_I2C_ADDR) continue;
        Wire.beginTransmission(addr);
        if (Wire.endTransmission() == 0) {
          foundAddr = addr;
          if (addr != 0x70) break;  // prefer specific address over PCA9685 All-Call 0x70
        }
      }

      if (foundAddr != 0) {
        snprintf(lastError_, sizeof(lastError_), "i2c_addr_0x%02X", foundAddr);
      } else {
        Wire.end();
        Wire.begin(I2C_SCL_PIN, I2C_SDA_PIN);
        Wire.setTimeOut(15);
        Wire.beginTransmission(PCA9685_I2C_ADDR);
        const bool swappedOk = (Wire.endTransmission() == 0);
        Wire.end();
        Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
        Wire.setTimeOut(15);

        if (swappedOk) {
          snprintf(lastError_, sizeof(lastError_), "i2c_sda_scl_swapped");
        } else if (!sdaPullUp && !sclPullUp) {
          snprintf(lastError_, sizeof(lastError_), "i2c_no_power_or_sda_scl");
        } else if (!sdaPullUp && sclPullUp) {
          snprintf(lastError_, sizeof(lastError_), "i2c_sda_disconnected");
        } else if (sdaPullUp && !sclPullUp) {
          snprintf(lastError_, sizeof(lastError_), "i2c_scl_disconnected");
        } else {
          snprintf(lastError_, sizeof(lastError_), "i2c_no_ack_check_gnd");
        }
      }

      if (logFailure) {
        Serial.printf(
            "[servo] PCA9685 not found at 0x%02X | SDA(GPIO %d) pullup=%d | SCL(GPIO %d) pullup=%d | diag=%s\n",
            PCA9685_I2C_ADDR, I2C_SDA_PIN, sdaPullUp ? 1 : 0, I2C_SCL_PIN, sclPullUp ? 1 : 0, lastError_);
      }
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
