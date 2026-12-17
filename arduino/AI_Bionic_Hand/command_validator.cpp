#include "command_validator.h"

const char* toString(ValidationError e) {
  switch (e) {
    case ValidationError::None:          return "ok";
    case ValidationError::BadFrameCount: return "bad_frame_count";
    case ValidationError::BadPosition:   return "position_out_of_range";
    case ValidationError::BadMoveTime:   return "move_ms_out_of_range";
    case ValidationError::BadHoldTime:   return "hold_ms_out_of_range";
    case ValidationError::TooFast:       return "speed_limit_exceeded";
    case ValidationError::TooLong:       return "total_duration_exceeded";
  }
  return "invalid";
}

ValidationError validateFrames(const Frame* frames, uint8_t count, const uint8_t start[ACTUATOR_COUNT]) {
  if (count < 1 || count > MAX_FRAMES) return ValidationError::BadFrameCount;
  uint32_t total = 0;
  const uint8_t* prev = start;
  for (uint8_t i = 0; i < count; i++) {
    const Frame& f = frames[i];
    uint8_t travel = 0;
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) {
      if (f.p[a] > 100) return ValidationError::BadPosition;
      uint8_t d = f.p[a] > prev[a] ? f.p[a] - prev[a] : prev[a] - f.p[a];
      if (d > travel) travel = d;
    }
    if (f.move_ms < MIN_MOVE_MS || f.move_ms > MAX_MOVE_MS) return ValidationError::BadMoveTime;
    if (f.hold_ms > MAX_HOLD_MS) return ValidationError::BadHoldTime;
    // travel% * ms_per_full_travel / 100 must not exceed move_ms (integer form).
    if ((uint32_t)travel * MIN_MS_PER_FULL_TRAVEL > (uint32_t)f.move_ms * 100) return ValidationError::TooFast;
    total += f.move_ms + f.hold_ms;
    prev = f.p;
  }
  if (total > MAX_TOTAL_MS) return ValidationError::TooLong;
  return ValidationError::None;
}

uint32_t plannedDurationMs(const Command& cmd) {
  uint32_t total = 0;
  for (uint8_t i = 0; i < cmd.frame_count; i++) total += cmd.frames[i].move_ms + cmd.frames[i].hold_ms;
  return total + (cmd.return_to_rest ? RETURN_TO_REST_MS : 0);
}
