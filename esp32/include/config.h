// =============================================================================
//  Hardware configuration & safety limits.  READ docs/HARDWARE_GUIDE.md FIRST.
//  Values marked VERIFY are assumptions until the real components are identified.
// =============================================================================
#pragma once
#include <stdint.h>
#if __has_include(<sdkconfig.h>)
#include <sdkconfig.h>  // defines CONFIG_IDF_TARGET_ESP32C3 etc.
#endif

// =============================================================================
//  BOARD PINS  -  make these match YOUR wiring.                         VERIFY
// =============================================================================
#if defined(CONFIG_IDF_TARGET_ESP32C3)
// ESP32-C3 (single core, GPIO 0-21). Avoid: 2, 8, 9 (strapping pins - 9 is the BOOT
// button, 8 is the LED on SuperMini boards), 12-17 (flash), 18-19 (USB), 20-21 (UART0).
// Free and safe for I2C: 0, 1, 3, 4, 5, 6, 7, 10.
#define I2C_SDA_PIN           6
#define I2C_SCL_PIN           7
#define ESTOP_BUTTON_PIN      9    // on-board BOOT button, active LOW
#define STATUS_LED_PIN        -1   // SuperMini: 8 (blue, active LOW). DevKitM-1: leave -1 (RGB LED)
#define STATUS_LED_ACTIVE_LOW 1
// Some ESP32-C3 SuperMini boards cannot connect to Wi-Fi at full transmit power
// (antenna/layout issue). If yours never connects, set this to 1.
#define WIFI_REDUCED_TX_POWER 0
#else
// Classic ESP32-WROOM-32 DevKit
#define I2C_SDA_PIN           21
#define I2C_SCL_PIN           22
#define ESTOP_BUTTON_PIN      0    // on-board BOOT button, active LOW
#define STATUS_LED_PIN        2    // on-board LED on many DevKits (-1 = none)
#define STATUS_LED_ACTIVE_LOW 0
#define WIFI_REDUCED_TX_POWER 0
#endif

static_assert(I2C_SDA_PIN != I2C_SCL_PIN, "SDA and SCL must be different pins");
static_assert(I2C_SDA_PIN != ESTOP_BUTTON_PIN && I2C_SCL_PIN != ESTOP_BUTTON_PIN,
              "an I2C pin is also the e-stop (BOOT) button - pressing it would corrupt I2C");
static_assert(STATUS_LED_PIN < 0 || (STATUS_LED_PIN != I2C_SDA_PIN && STATUS_LED_PIN != I2C_SCL_PIN),
              "the status LED pin is also an I2C pin - set STATUS_LED_PIN to -1");

#define FW_VERSION       "0.2.0"  // 0.2: five fingers, MG995R servos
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
// The PCA9685's internal oscillator is nominally 25 MHz but varies per chip;
// Adafruit's examples use 27 MHz. Pulse-width error is absorbed by calibration.
#define PCA9685_OSC_HZ   27000000UL
#define SERVO_PWM_HZ     50        // standard analog hobby servo frame rate

// ----------------------------------------------------------------------------
// Actuators & calibration
// ----------------------------------------------------------------------------
#define ACTUATOR_COUNT 5  // must match gesture_library/gestures.json "actuators"

struct ActuatorConfig {
  const char* name;
  uint8_t  output;     // PCA9685 channel (0-15) or ESP32 GPIO number
  uint16_t open_us;    // pulse at 0 %   (finger fully extended)  - from calibration
  uint16_t closed_us;  // pulse at 100 % (finger fully flexed)    - from calibration
  uint16_t min_us;     // hard limit: never output less than this
  uint16_t max_us;     // hard limit: never output more than this
};

// Servos: 5 x TowerPro MG995R (metal gear, ~10 kg.cm). One servo per finger, on
// PCA9685 channels 0-4 in the same order as "actuators" in gestures.json.
//
// !!! PLACEHOLDER VALUES - NOT CALIBRATED !!!
// Find real open_us/closed_us with the serial console (docs/SETUP_GUIDE.md, step 9),
// keeping a few degrees away from any point where the mechanism binds or the servo buzzes.
// An MG995R is strong enough to snap a printed finger or tendon: approach the ends in
// small steps. The firmware refuses to move while open_us == closed_us.
// GPIO numbers (if SERVO_DRIVER_GPIO) must be output-capable, non-strapping pins, e.g. 25, 26, 27, 32, 33.
static const ActuatorConfig ACTUATORS[ACTUATOR_COUNT] = {
  // name     out  open_us closed_us min_us max_us
  {"thumb",   0,   1500,   1500,     1000,  2000},
  {"index",   1,   1500,   1500,     1000,  2000},
  {"middle",  2,   1500,   1500,     1000,  2000},
  {"ring",    3,   1500,   1500,     1000,  2000},
  {"little",  4,   1500,   1500,     1000,  2000},
};

// Set to 1 only after open_us/closed_us above have been measured on the real hand.
// While 0, network gesture commands are refused (serial calibration still works).
#define HAND_CALIBRATED 0

// Rest pose in percent - must equal "rest_pose" in gestures.json.
static const uint8_t REST_POSE[ACTUATOR_COUNT] = {0, 0, 0, 0, 0};

// Absolute pulse bounds for the serial calibration console (typical hobby-servo range).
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
#define MIN_MS_PER_FULL_TRAVEL   500   // a 0->100 % sweep must take at least this long (MG995R)
#define RETURN_TO_REST_MS        800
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
#define ESTOP_DEBOUNCE_MS       30
#define COMMAND_HISTORY_SIZE    16   // recent command IDs kept for de-duplication
#define MAX_BODY_BYTES          4096
#define WIFI_RETRY_INTERVAL_MS  10000
#define WIFI_CONNECT_TIMEOUT_MS 12000
#define WIFI_AP_SSID            "BionicHand-Setup"
#define CLOUD_SYNC_IDLE_MS      500
#define CLOUD_SYNC_ACTIVE_MS    200
#define CLOUD_HTTP_TIMEOUT_MS   2500
// 1 only for testing against `npm run dev` on your LAN: plain http:// sends the
// device token unencrypted and lets anyone on the network inject commands.
#define CLOUD_ALLOW_PLAIN_HTTP  0
