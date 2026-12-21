const ERROR_MESSAGES: Record<string, string> = {
  i2c_sda_disconnected:
    "SDA wire (GPIO 21) is disconnected while SCL (GPIO 22) is active. Connect PCA9685 SDA to GPIO 21, then click Reset.",
  i2c_scl_disconnected:
    "SCL wire (GPIO 22) is disconnected while SDA (GPIO 21) is active. Connect PCA9685 SCL to GPIO 22, then click Reset.",
  i2c_no_power_or_sda_scl:
    "No signal on GPIO 21 (SDA) or GPIO 22 (SCL). Check PCA9685 3.3V VCC, GND, and both SDA/SCL wires, then click Reset.",
  i2c_sda_scl_swapped:
    "PCA9685 detected with SDA and SCL swapped! Wire GPIO 21 -> SDA and GPIO 22 -> SCL, then click Reset.",
  i2c_no_ack_check_gnd:
    "GPIO 21 (SDA) and GPIO 22 (SCL) are pulled high, but 0x40 did not respond. Check common GND between ESP32 and PCA9685, then click Reset.",
  driver_not_found:
    "PCA9685 not detected at 0x40. Check GPIO 21 (SDA), GPIO 22 (SCL), 3.3V VCC, and GND wiring, then click Reset.",
  exec_watchdog:
    "Motion execution watchdog tripped. Inspect servos and mechanical travel, then click Reset.",
};

/** Maps firmware error codes (including I2C pin diagnostics) to actionable guidance. */
export function formatDeviceError(code?: string): string {
  if (!code) {
    return "Hardware fault latched on ESP32. Inspect PCA9685 wiring and click Reset.";
  }
  if (ERROR_MESSAGES[code]) {
    return ERROR_MESSAGES[code];
  }
  const addrMatch = /^i2c_addr_(0x[0-9a-fA-F]{2})$/.exec(code);
  if (addrMatch) {
    return `PCA9685 responded at ${addrMatch[1]} instead of 0x40. Check A0-A5 address solder jumpers on the driver board.`;
  }
  return `Hardware fault (${code}). Inspect PCA9685 wiring and click Reset.`;
}
