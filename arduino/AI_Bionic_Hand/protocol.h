// Data structures shared by the firmware modules (protocol v1).
#pragma once
#include <stdint.h>
#include "config.h"

#define COMMAND_ID_MAX 40
#define GESTURE_ID_MAX 32

struct Frame {
  uint8_t  p[ACTUATOR_COUNT];  // flexion percent 0..100
  uint16_t move_ms;
  uint16_t hold_ms;
};

struct Command {
  char    id[COMMAND_ID_MAX + 1];
  char    gesture_id[GESTURE_ID_MAX + 1];
  Frame   frames[MAX_FRAMES];
  uint8_t frame_count;
  bool    return_to_rest;
};

enum class CommandState : uint8_t { Accepted, Executing, Completed, Aborted, Failed };
enum class DeviceState : uint8_t { Idle, Executing, Estop, Error };

inline const char* toString(CommandState s) {
  switch (s) {
    case CommandState::Accepted:  return "accepted";
    case CommandState::Executing: return "executing";
    case CommandState::Completed: return "completed";
    case CommandState::Aborted:   return "aborted";
    case CommandState::Failed:    return "failed";
  }
  return "unknown";
}

inline const char* toString(DeviceState s) {
  switch (s) {
    case DeviceState::Idle:      return "idle";
    case DeviceState::Executing: return "executing";
    case DeviceState::Estop:     return "estop";
    case DeviceState::Error:     return "error";
  }
  return "error";
}
