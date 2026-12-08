#include "motion_controller.h"

// Smoothstep easing: zero velocity at both ends -> gentler on gears and tendons.
static float ease(float t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3.0f - 2.0f * t);
}

void MotionController::begin(ServoOutput* out) {
  out_ = out;
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) cur_[a] = REST_POSE[a];
}

void MotionController::start(const Command& cmd, uint32_t now) {
  if (!out_->anyEnergized()) {
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) cur_[a] = REST_POSE[a];
  }
  count_ = 0;
  for (uint8_t i = 0; i < cmd.frame_count && i < MAX_FRAMES; i++) frames_[count_++] = cmd.frames[i];
  if (cmd.return_to_rest) {
    Frame& r = frames_[count_++];
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) r.p[a] = REST_POSE[a];
    r.move_ms = RETURN_TO_REST_MS;
    r.hold_ms = 0;
  }
  index_ = 0;
  moving_ = true;
  active_ = true;
  phaseStart_ = now;
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) from_[a] = cur_[a];
  writePose(now, true);
}

void MotionController::abortAndRelax() {
  active_ = false;
  out_->relaxAll();
}

bool MotionController::update(uint32_t now) {
  if (!active_) return false;
  const Frame& f = frames_[index_];
  // Defensive: a timestamp older than phaseStart_ must not wrap to ~2^32.
  int32_t signedElapsed = (int32_t)(now - phaseStart_);
  uint32_t elapsed = signedElapsed < 0 ? 0 : (uint32_t)signedElapsed;

  if (moving_) {
    // move_ms is rejected below MIN_MOVE_MS; the zero guard avoids a div-by-zero
    // if a future path starts a frame the validator did not see.
    float t = f.move_ms == 0 ? 1.0f : ease((float)elapsed / (float)f.move_ms);
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) cur_[a] = from_[a] + ((float)f.p[a] - from_[a]) * t;
    if (elapsed >= f.move_ms) {
      for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) cur_[a] = f.p[a];
      moving_ = false;
      phaseStart_ = now;
    }
  } else if (elapsed >= f.hold_ms) {
    index_++;
    if (index_ >= count_) {
      active_ = false;
      writePose(now, true);
      return true;
    }
    for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) from_[a] = cur_[a];
    moving_ = true;
    phaseStart_ = now;
  }
  writePose(now, false);
  return false;
}

void MotionController::writePose(uint32_t now, bool force) {
  if (!force && now - lastWrite_ < SERVO_WRITE_PERIOD_MS) return;
  lastWrite_ = now;
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) out_->writePercent(a, cur_[a]);
}

void MotionController::currentPose(uint8_t out[ACTUATOR_COUNT]) const {
  for (uint8_t a = 0; a < ACTUATOR_COUNT; a++) out[a] = (uint8_t)(cur_[a] + 0.5f);
}
