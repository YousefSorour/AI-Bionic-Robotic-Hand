// Non-blocking keyframe interpolation. Call update() periodically; it never delays.
#pragma once
#include "protocol.h"
#include "servo_output.h"

class MotionController {
 public:
  void begin(ServoOutput* out);

  // Start an already-validated command. If outputs are relaxed, the hand is
  // assumed to be at REST_POSE (we only relax at rest).
  void start(const Command& cmd, uint32_t now);
  // Stop immediately and de-energise all servos.
  void abortAndRelax();
  // Advance the motion. Returns true exactly once, on the tick the sequence finishes.
  bool update(uint32_t now);

  bool active() const { return active_; }
  void currentPose(uint8_t out[ACTUATOR_COUNT]) const;
  ServoOutput* output() { return out_; }

 private:
  void writePose(uint32_t now, bool force);

  ServoOutput* out_ = nullptr;
  Frame frames_[MAX_FRAMES + 1];  // +1 for the automatic return-to-rest
  uint8_t count_ = 0;
  uint8_t index_ = 0;
  bool moving_ = false;  // true = MOVE phase, false = HOLD phase
  bool active_ = false;
  uint32_t phaseStart_ = 0;
  uint32_t lastWrite_ = 0;
  float from_[ACTUATOR_COUNT] = {};
  float cur_[ACTUATOR_COUNT] = {};
};
