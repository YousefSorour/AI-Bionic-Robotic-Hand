// Pure validation logic (no Arduino dependencies) - mirrors
// backend/app/services/gesture_engine.py::validate_frames.
#pragma once
#include "protocol.h"

enum class ValidationError : uint8_t {
  None, BadFrameCount, BadPosition, BadMoveTime, BadHoldTime, TooFast, TooLong
};

const char* toString(ValidationError e);

// `start` is the pose the hand is in before the first frame (used for the speed check).
ValidationError validateFrames(const Frame* frames, uint8_t count, const uint8_t start[ACTUATOR_COUNT]);

// Planned duration including the optional return-to-rest move.
uint32_t plannedDurationMs(const Command& cmd);
