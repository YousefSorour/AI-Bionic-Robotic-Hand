export type DeviceState = "idle" | "executing" | "estop" | "error";
export type CommandState = "accepted" | "executing" | "completed" | "aborted" | "failed" | "unknown";

export interface Frame {
  p: number[];
  move_ms: number;
  hold_ms: number;
}

export interface DeviceCommand {
  command_id: string;
  type: "execute_gesture";
  gesture_id: string;
  frames: Frame[];
  return_to_rest: true;
}

export interface CommandStatus {
  command_id: string;
  status: CommandState;
  error: string | null;
}

export interface DeviceHealth {
  device: string;
  firmware: string;
  protocol: number;
  state: DeviceState;
  uptime_ms: number;
  actuators: number;
  current_command_id: string | null;
  wifi_rssi: number | null;
  calibrated: boolean;
  driver_ok?: boolean;
  energized?: boolean;
  cloud_configured?: boolean;
  pose?: number[];
  last_error?: string;
}

export interface StoredHealth extends DeviceHealth {
  updated_at_ms: number;
}

export interface ActuatorDef {
  key: string;
  description: string;
}

export interface GestureKeyframe {
  pose: Record<string, number>;
  move_ms: number;
  hold_ms: number;
}

export interface GestureDef {
  gesture_id: string;
  name_ar: string;
  name_en: string;
  handshape: string;
  description: string;
  linguistic_validation: {
    status: "unverified" | "verified" | "rejected";
    source: string | null;
    verified_by: string | null;
  };
  mechanical_validation: {
    status: "untested" | "tested" | "calibrated" | "failed";
    notes: string | null;
  };
  keyframes: GestureKeyframe[];
}

export interface IntentDef {
  intent_id: string;
  label_ar: string;
  label_en: string;
  description: string;
  phrases: { ar: string[]; en: string[] };
  gesture_id: string | null;
  unsupported_reason_ar?: string | null;
  translation_note?: string | null;
}

export interface GestureLibraryFile {
  schema_version: 1;
  target_sign_language: string;
  notice: string;
  actuators: ActuatorDef[];
  rest_pose: Record<string, number>;
  gestures: GestureDef[];
  intents: IntentDef[];
}

export interface SignStep {
  intent_id: string;
  intent_label_ar: string;
  gesture_id: string | null;
  reason_ar: string | null;
  frames?: Frame[];
}

export interface Interpretation {
  status: "success" | "unsupported" | "ambiguous";
  original_text: string;
  normalized_text: string;
  language: "ar" | "en" | "unknown";
  intent_id: string | null;
  intent_label_ar: string | null;
  normalized_meaning: string | null;
  target_language: string;
  gesture_id: string | null;
  confidence: number;
  method: "rules" | "llm" | "none";
  reason: string | null;
  reason_ar: string | null;
  detected_intents: string[];
  signs: SignStep[];
}

export interface ActivityEvent {
  ts: number;
  kind: "command" | "stop" | "reset" | "error" | "message";
  summary: string;
}

export type TranslationSegmentStatus =
  | "exact"
  | "substitute"
  | "missing_vocab"
  | "untranslatable_hardware";

export type HardwareLimitation =
  | "none"
  | "two_hands"
  | "wrist_or_arm_motion"
  | "no_vocab"
  | "negation_or_question";

export interface RemoteSignEntry {
  sign_id: string;
  category: "handshape" | "number" | "letter_ar" | "letter_en" | "word" | "phrase" | "unsupported_motion";
  name_ar: string;
  name_en: string;
  hand_requirement:
    | "right_hand_static"
    | "right_hand_sequence"
    | "two_hands_required"
    | "wrist_or_arm_required"
    | "facial_grammar_required";
  can_execute: boolean;
  handshape_summary: string;
  keywords: string[];
  frames: Frame[];
  alternative_sign_id?: string | null;
  limitation_note_ar?: string | null;
  limitation_note_en?: string | null;
}

export interface CatalogStats {
  source: "supabase_remote" | "local_fallback";
  total_signs: number;
  executable_signs: number;
  unsupported_signs: number;
}

export interface TranslationSegment {
  source_text: string;
  meaning_ar: string;
  meaning_en: string;
  status: TranslationSegmentStatus;
  gesture_id: string | null;
  alternative_gesture_id: string | null;
  limitation: HardwareLimitation;
  reason_ar: string;
  reason_en: string;
  frames?: Frame[];
  source?: "supabase_remote" | "local_core";
}

export interface TranslationAnalysis {
  original_text: string;
  overall_status: "translatable" | "partial" | "untranslatable";
  can_actuate_right_hand: boolean;
  method: "llm" | "rules";
  llm_provider: string | null;
  catalog_source?: "supabase_remote" | "local_fallback";
  catalog_total_signs?: number;
  summary_ar: string;
  summary_en: string;
  missing_vocabulary: string[];
  hardware_blockers: string[];
  segments: TranslationSegment[];
  sequence_gesture_ids: string[];
}
