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
#define I2C_SDA_PIN           19
#define I2C_SCL_PIN           18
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
#define SERVO_PWM_HZ     50        // standard analog hobby servo frame rate

// Calibrated 12-bit PCA9685 pulse tick bounds (50 Hz, 4096 ticks/frame)
// Matching tested Arduino Uno calibration sketch (SERVOMIN 120 .. SERVOMAX 600).
#define SERVOMIN 120
#define SERVOMAX 600
#define ANGLE_TO_TICKS(deg) ((uint16_t)(SERVOMIN + ((long)(deg) * (SERVOMAX - SERVOMIN) + 90L) / 180L))
#define TICKS_TO_US(ticks)  ((uint16_t)(((long)(ticks) * 20000L + 2048L) / 4096L))
#define ANGLE_TO_US(deg)    TICKS_TO_US(ANGLE_TO_TICKS(deg))

// ----------------------------------------------------------------------------
// Actuators & calibration
// ----------------------------------------------------------------------------
#define ACTUATOR_COUNT 5  // must match gesture_library/gestures.json "actuators"

struct ActuatorConfig {
  const char* name;
  uint8_t  output;       // PCA9685 channel (0-15) or ESP32 GPIO number
  uint16_t open_us;      // pulse at 0 %   (finger fully extended)  - from calibration
  uint16_t closed_us;    // pulse at 100 % (finger fully flexed)    - from calibration
  uint16_t min_us;       // hard limit: never output less than this
  uint16_t max_us;       // hard limit: never output more than this
  uint8_t  open_angle;   // calibrated open angle (0..180) from Arduino Uno calibration
  uint8_t  closed_angle; // calibrated closed angle (0..180) from Arduino Uno calibration
};

// Servos: 5 x TowerPro MG995R (metal gear, ~10 kg.cm).
// Logical actuator index stays [0:thumb, 1:index, 2:middle, 3:ring, 4:little] to match
// gestures.json & Vercel API, while PCA9685 channel order is wired physically as:
//   CH0 -> openAngles[0]=180, closedAngles[0]=50 (Thumb  / الإبهام)
//   CH1 -> openAngles[1]=180, closedAngles[1]=70 (Little / الخنصر)
//   CH2 -> openAngles[2]=170, closedAngles[2]=30 (Ring   / البنصر)
//   CH3 -> openAngles[3]=180, closedAngles[3]=55 (Middle / الوسطى)
//   CH4 -> openAngles[4]=180, closedAngles[4]=40 (Index  / السبابة)
static const uint8_t CALIBRATED_OPEN_ANGLES_CH[ACTUATOR_COUNT]   = {180, 180, 170, 180, 180};
static const uint8_t CALIBRATED_CLOSED_ANGLES_CH[ACTUATOR_COUNT] = {50, 70, 30, 55, 40};

static const ActuatorConfig ACTUATORS[ACTUATOR_COUNT] = {
  // name     out  open_us          closed_us         min_us max_us open_deg closed_deg
  {"thumb",   0,   ANGLE_TO_US(180), ANGLE_TO_US(50),  500,   3000,  180,     50},
  {"index",   4,   ANGLE_TO_US(180), ANGLE_TO_US(40),  500,   3000,  180,     40},
  {"middle",  3,   ANGLE_TO_US(180), ANGLE_TO_US(55),  500,   3000,  180,     55},
  {"ring",    2,   ANGLE_TO_US(170), ANGLE_TO_US(30),  500,   3000,  170,     30},
  {"little",  1,   ANGLE_TO_US(180), ANGLE_TO_US(70),  500,   3000,  180,     70},
};

// Enabled (1) with calibrated Arduino Uno endpoints (SERVOMIN 120 .. SERVOMAX 600).
#define HAND_CALIBRATED 1

// Rest pose in percent - must equal "rest_pose" in gestures.json.
static const uint8_t REST_POSE[ACTUATOR_COUNT] = {0, 0, 0, 0, 0};

// Absolute pulse bounds for the serial calibration console (covers 120..600 PCA9685 ticks).
#define CAL_ABS_MIN_US 500
#define CAL_ABS_MAX_US 3000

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
#define WIFI_RETRY_INTERVAL_MS   3500
#define WIFI_MAX_CONNECT_RETRIES 3
#define WIFI_AP_SSID             "BionicHand-Setup"
#define CLOUD_SYNC_IDLE_MS       500
#define CLOUD_SYNC_ACTIVE_MS     200
#define CLOUD_HTTP_TIMEOUT_MS    2500
// 1 only for testing against `npm run dev` on your LAN: plain http:// sends the
// device token unencrypted and lets anyone on the network inject commands.
#define CLOUD_ALLOW_PLAIN_HTTP   0
