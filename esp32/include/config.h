// =============================================================================
//  Hardware configuration & safety limits.  READ docs/HARDWARE_GUIDE.md FIRST.
//  Values marked VERIFY are assumptions until the real components are identified.
// =============================================================================
#pragma once
#include <stdint.h>

#define FW_VERSION       "0.1.0"
#define PROTOCOL_VERSION 1
#define DEVICE_NAME      "bionic-hand"  // mDNS -> http://bionic-hand.local

// ----------------------------------------------------------------------------
// Servo output driver                                                  VERIFY
// ----------------------------------------------------------------------------
#define SERVO_DRIVER_PCA9685 1  // I2C 16-channel PCA9685 board
#define SERVO_DRIVER_GPIO    2  // servo signal wires straight to ESP32 GPIOs
#define SERVO_DRIVER         SERVO_DRIVER_PCA9685

// PCA9685 (only used when SERVO_DRIVER == SERVO_DRIVER_PCA9685)
#define PCA9685_I2C_ADDR 0x40      // default with no address jumpers soldered
#define I2C_SDA_PIN      21        // ESP32 DevKit default SDA   VERIFY
#define I2C_SCL_PIN      22        // ESP32 DevKit default SCL   VERIFY
// The PCA9685's internal oscillator is nominally 25 MHz but varies per chip;
// Adafruit's examples use 27 MHz. Pulse-width error is absorbed by calibration.
#define PCA9685_OSC_HZ   27000000UL
#define SERVO_PWM_HZ     50        // standard analog hobby servo frame rate

// ----------------------------------------------------------------------------
// Actuators & calibration
// ----------------------------------------------------------------------------
#define ACTUATOR_COUNT 3  // must match gesture_library/gestures.json "actuators"

struct ActuatorConfig {
  const char* name;
  uint8_t  output;     // PCA9685 channel (0-15) or ESP32 GPIO number
  uint16_t open_us;    // pulse at 0 %   (finger fully extended)  - from calibration
  uint16_t closed_us;  // pulse at 100 % (finger fully flexed)    - from calibration
  uint16_t min_us;     // hard limit: never output less than this
  uint16_t max_us;     // hard limit: never output more than this
};

// !!! PLACEHOLDER VALUES - NOT CALIBRATED !!!
// Find real open_us/closed_us with the serial console (docs/TESTING.md, "Calibration"),
// keeping a few degrees away from any point where the mechanism binds or the servo buzzes.
// GPIO numbers (if SERVO_DRIVER_GPIO) must be output-capable, non-strapping pins, e.g. 25, 26, 27.
static const ActuatorConfig ACTUATORS[ACTUATOR_COUNT] = {
  // name     out  open_us closed_us min_us max_us
  {"thumb",   0,   1500,   1500,     1000,  2000},
  {"index",   1,   1500,   1500,     1000,  2000},
  {"others",  2,   1500,   1500,     1000,  2000},
};

// Set to 1 only after open_us/closed_us above have been measured on the real hand.
// While 0, network gesture commands are refused (serial calibration still works).
#define HAND_CALIBRATED 0

// Rest pose in percent - must equal "rest_pose" in gestures.json.
static const uint8_t REST_POSE[ACTUATOR_COUNT] = {0, 0, 0};

// Absolute pulse bounds for the serial calibration console (typical SG90 range).
#define CAL_ABS_MIN_US 500
#define CAL_ABS_MAX_US 2500

// ----------------------------------------------------------------------------
// Motion safety limits - MUST mirror backend/app/config.py
// ----------------------------------------------------------------------------
#define MAX_FRAMES               12
#define MIN_MOVE_MS              150
#define MAX_MOVE_MS              5000
#define MAX_HOLD_MS              5000
#define MAX_TOTAL_MS             20000
#define MIN_MS_PER_FULL_TRAVEL   300   // a 0->100 % sweep must take at least this long
#define RETURN_TO_REST_MS        600
#define EXEC_WATCHDOG_MARGIN_MS  2000  // abort if a sequence overruns its plan by this much

// The automatic return-to-rest frame is not in the command, so these must hold
// even for a full 0→100 % return. update() also divides by move_ms.
static_assert(MIN_MOVE_MS > 0, "move time is used as a divisor");
static_assert(RETURN_TO_REST_MS >= MIN_MOVE_MS, "return-to-rest is below the minimum move time");
static_assert(RETURN_TO_REST_MS <= MAX_MOVE_MS, "return-to-rest exceeds the maximum move time");
static_assert(RETURN_TO_REST_MS >= MIN_MS_PER_FULL_TRAVEL,
              "a full return-to-rest sweep would break the speed limit");

// De-energise servos after this long idle at rest (less heat, no buzzing).
#define RELAX_WHEN_IDLE 1
#define IDLE_RELAX_MS   3000

// ----------------------------------------------------------------------------
// Tasks, I/O, network
// ----------------------------------------------------------------------------
#define CONTROL_PERIOD_MS       10   // control task tick (100 Hz)
#define SERVO_WRITE_PERIOD_MS   20   // output refresh (one servo frame)
#define ESTOP_BUTTON_PIN        0    // DevKit "BOOT" button, active LOW   VERIFY
#define ESTOP_DEBOUNCE_MS       30
#define STATUS_LED_PIN          2    // on-board LED on many DevKits (-1 = none)  VERIFY
#define COMMAND_HISTORY_SIZE    16   // recent command IDs kept for de-duplication
#define MAX_BODY_BYTES          4096
#define WIFI_RETRY_INTERVAL_MS  10000
