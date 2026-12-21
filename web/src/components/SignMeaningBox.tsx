"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Layers, Mic, MicOff, Play, Plus, Save, Send, Trash2, Zap } from "lucide-react";
import type { GestureItem, SequenceStepInput } from "@/hooks/useHandConsole";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SavedSequence {
  name: string;
  steps: SequenceStepInput[];
}

interface SignMeaningBoxProps {
  currentSignMeaning: string;
  currentGloss: string;
  activeGestureId: string;
  confidence: number | null;
  methodLabel: string;
  activePose: number[];
  gestures: GestureItem[];
  llmConfigured?: boolean;
  llmProvider?: string | null;
  feedback: string;
  busy: boolean;
  isExecuting?: boolean;
  onSendMessage: (text: string) => void;
  onRunGesture: (gestureId: string) => void;
  onRunSequence: (steps: SequenceStepInput[], name: string) => void;
}

const STORAGE_KEY = "bionic_rh_sequences_v1";

const QUICK_PHRASES = [
  "السلام عليكم",
  "تمام",
  "موافق",
  "بحبك",
  "اتصل بي",
  "عاش",
  "واحد",
  "خمسة",
  "توقف",
  "شكراً",
];

function poseRecordToArray(p?: Record<string, number>): number[] {
  return [p?.thumb ?? 0, p?.index ?? 0, p?.middle ?? 0, p?.ring ?? 0, p?.little ?? 0];
}

export default function SignMeaningBox({
  currentSignMeaning,
  currentGloss,
  activeGestureId,
  confidence,
  methodLabel,
  activePose,
  gestures,
  llmConfigured = false,
  llmProvider = null,
  feedback,
  busy,
  isExecuting = false,
  onSendMessage,
  onRunGesture,
  onRunSequence,
}: SignMeaningBoxProps) {
  const [text, setText] = useState("");
  const [voiceLang, setVoiceLang] = useState<"ar-EG" | "en-US">("ar-EG");
  const [listening, setListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  // Unified vocabulary mode: Instant single actuation vs Multi-sign Sequence Builder
  const [vocabMode, setVocabMode] = useState<"instant" | "sequence">("instant");
  const [seqName, setSeqName] = useState("My Right-Hand Phrase");
  const [steps, setSteps] = useState<SequenceStepInput[]>([]);
  const [saved, setSaved] = useState<SavedSequence[]>([]);
  const [defaultHoldMs, setDefaultHoldMs] = useState(1100);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedSequence[];
        if (Array.isArray(parsed)) setSaved(parsed);
      }
    } catch {
      // Ignore invalid localStorage payload
    }
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const totalDurationMs = steps.reduce((sum, s) => sum + s.move_ms + s.hold_ms, 0);

  const toggleVoice = () => {
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceHint("Voice input requires Chrome / Edge / Safari SpeechRecognition.");
      return;
    }

    const rec = new Ctor();
    rec.lang = voiceLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (ev) => {
      let combined = "";
      let isFinal = false;
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i]?.[0]?.transcript ?? "";
        if (ev.results[i]?.isFinal) isFinal = true;
      }
      const cleaned = combined.trim();
      if (cleaned) setText(cleaned);
      if (isFinal && cleaned) {
        setListening(false);
        setVoiceHint("");
        onSendMessage(cleaned);
      }
    };
    rec.onerror = (ev) => {
      setListening(false);
      setVoiceHint(`Mic error: ${ev.error ?? "permission denied"}`);
    };
    rec.onend = () => {
      setListening(false);
    };

    recRef.current = rec;
    setVoiceHint(`Listening (${voiceLang})... Speak now`);
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setVoiceHint("Could not start microphone.");
    }
  };

  const handleVocabChipClick = (g: GestureItem) => {
    if (vocabMode === "instant") {
      onRunGesture(g.gesture_id);
      return;
    }
    if (steps.length >= 12) return;
    setSteps((prev) => [
      ...prev,
      {
        gestureId: g.gesture_id,
        label: `${g.name_ar} — ${g.name_en}`,
        pose: poseRecordToArray(g.target_pose),
        move_ms: 700,
        hold_ms: defaultHoldMs,
      },
    ]);
  };

  const captureCurrentPose = () => {
    if (steps.length >= 12) return;
    const snap = activePose.map((v) => Math.max(0, Math.min(100, Math.round(v))));
    setSteps((prev) => [
      ...prev,
      {
        gestureId: "CUSTOM_POSE",
        label: `Custom [${snap.join(",")}]`,
        pose: snap,
        move_ms: 700,
        hold_ms: defaultHoldMs,
      },
    ]);
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const removeStep = (index: number) => {
    setSteps((prev) => prev.filter((_, idx) => idx !== index));
  };

  const updateHold = (index: number, holdMs: number) => {
    const clamped = Math.max(0, Math.min(5000, Math.round(holdMs) || 0));
    setSteps((prev) => prev.map((s, idx) => (idx === index ? { ...s, hold_ms: clamped } : s)));
  };

  const saveCurrentSequence = () => {
    if (!steps.length) return;
    const entry: SavedSequence = { name: seqName.trim() || "Untitled Sequence", steps };
    const next = [entry, ...saved.filter((s) => s.name !== entry.name)].slice(0, 8);
    setSaved(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  };

  const flexionSummary = `T:${Math.round(activePose[0] ?? 0)}%  I:${Math.round(activePose[1] ?? 0)}%  M:${Math.round(activePose[2] ?? 0)}%  R:${Math.round(activePose[3] ?? 0)}%  L:${Math.round(activePose[4] ?? 0)}%`;
  const displayMeaning = currentSignMeaning?.trim() ? currentSignMeaning : "Awaiting sign input...";

  return (
    <div className="sign-box-shell">
      <span className="cad-crosshair tl" aria-hidden="true">+</span>
      <span className="cad-crosshair tr" aria-hidden="true">+</span>
      <div className={`sign-box ${isExecuting ? "is-executing" : ""}`}>
        <div className="sign-box-header">
          <span className="sign-kicker mono">TRANSLATED SIGN &amp; SEQUENCE CONSOLE (RIGHT HAND)</span>
          <div className="sign-meta mono">
            {isExecuting && <span className="meta-tag accent">EXECUTING</span>}
            <span className="meta-tag accent">{activeGestureId}</span>
            {confidence !== null && (
              <span className="meta-tag">{Math.round(confidence * 100)}% CONF</span>
            )}
            <span className="meta-tag muted">
              {isExecuting ? "ACTIVE" : methodLabel}
              {llmConfigured && llmProvider ? ` · LLM:${llmProvider.toUpperCase()}` : ""}
            </span>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeGestureId}|${displayMeaning}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="sign-meaning-main"
            dir="auto"
          >
            {displayMeaning}
          </motion.div>
        </AnimatePresence>

        <div className="sign-subline mono">
          <span>{currentGloss}</span>
          <span className="cyan-text">{flexionSummary}</span>
        </div>

        <form
          className="sign-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            onSendMessage(text);
          }}
        >
          <input
            type="text"
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Speak or type Arabic/English (e.g. السلام عليكم، موافق، اتصل بي)..."
          />
          <button
            type="button"
            className="btn-ghost sm mono"
            onClick={() => setVoiceLang((prev) => (prev === "ar-EG" ? "en-US" : "ar-EG"))}
            title="Switch Voice Recognition Language"
          >
            {voiceLang === "ar-EG" ? "AR" : "EN"}
          </button>
          <button
            type="button"
            className={`btn-ghost ${listening ? "btn-mic-live" : ""}`}
            onClick={toggleVoice}
            disabled={busy}
            title="Voice-to-Sign Microphone"
          >
            {listening ? <MicOff size={14} strokeWidth={1.5} /> : <Mic size={14} strokeWidth={1.5} />}
            <span>{listening ? "Stop" : "Speak"}</span>
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            <Send size={14} strokeWidth={1.5} />
            <span>Actuate</span>
          </button>
        </form>

        {voiceHint && (
          <div className="feedback-bar mono" role="status">
            {voiceHint}
          </div>
        )}

        <div className="trigger-row">
          {QUICK_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              className="btn-chip"
              disabled={busy}
              onClick={() => {
                setText(phrase);
                onSendMessage(phrase);
              }}
            >
              {phrase}
            </button>
          ))}
        </div>

        {gestures.length > 0 && (
          <div className="presets-inline">
            <div className="vocab-mode-bar">
              <span className="presets-label mono">
                RIGHT-HAND VOCABULARY ({gestures.length}) ·{" "}
                {vocabMode === "instant" ? "CLICK TO ACTUATE" : "CLICK TO APPEND TO SEQUENCE"}
              </span>
              <div className="vocab-mode-tabs">
                <button
                  type="button"
                  className={`btn-chip sm ${vocabMode === "instant" ? "active" : ""}`}
                  onClick={() => setVocabMode("instant")}
                >
                  <Zap size={11} strokeWidth={1.5} />
                  <span className="mono">Instant</span>
                </button>
                <button
                  type="button"
                  className={`btn-chip sm ${vocabMode === "sequence" ? "active" : ""}`}
                  onClick={() => setVocabMode("sequence")}
                >
                  <Layers size={11} strokeWidth={1.5} />
                  <span className="mono">Sequence ({steps.length})</span>
                </button>
              </div>
            </div>

            <div className="trigger-row">
              {gestures.map((g) => (
                <button
                  key={g.gesture_id}
                  type="button"
                  disabled={busy || (vocabMode === "sequence" && steps.length >= 12)}
                  className={`btn-chip ${vocabMode === "instant" && activeGestureId === g.gesture_id ? "active" : ""}`}
                  onClick={() => handleVocabChipClick(g)}
                  title={
                    vocabMode === "instant"
                      ? `Actuate ${g.name_en} (${g.handshape})`
                      : `Append ${g.name_en} to sequence`
                  }
                >
                  {vocabMode === "sequence" && <Plus size={11} strokeWidth={1.5} />}
                  <span>{g.name_ar}</span>
                  <span className="chip-sub">{g.name_en}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {vocabMode === "sequence" && (
          <div className="seq-panel">
            <div className="seq-toolbar-row">
              <input
                type="text"
                value={seqName}
                onChange={(e) => setSeqName(e.target.value)}
                placeholder="Sequence name (e.g. Greeting + Agree)"
                style={{ flex: 1, minWidth: 160 }}
              />
              <label className="mono" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 10 }}>
                <span>HOLD</span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  value={defaultHoldMs}
                  onChange={(e) => setDefaultHoldMs(Math.max(0, Math.min(5000, Number(e.target.value) || 0)))}
                  style={{ width: 74, padding: "5px 8px", fontSize: 11 }}
                />
              </label>
              <span className="mono badge-soft">
                {steps.length}/12 · {(totalDurationMs / 1000).toFixed(1)}S / 20S
              </span>
            </div>

            <div className="trigger-row">
              <button type="button" className="btn-ghost sm" onClick={captureCurrentPose} disabled={steps.length >= 12}>
                <Plus size={12} strokeWidth={1.5} />
                <span>Capture Pose</span>
              </button>
              <button type="button" className="btn-ghost sm" onClick={saveCurrentSequence} disabled={!steps.length}>
                <Save size={12} strokeWidth={1.5} />
                <span>Save</span>
              </button>
              {steps.length > 0 && (
                <button type="button" className="btn-ghost sm" onClick={() => setSteps([])}>
                  <Trash2 size={12} strokeWidth={1.5} />
                  <span>Clear</span>
                </button>
              )}
              <button
                type="button"
                className="btn-primary sm"
                style={{ marginLeft: "auto" }}
                disabled={busy || steps.length === 0 || totalDurationMs > 20000}
                onClick={() => onRunSequence(steps, seqName)}
              >
                <Play size={12} strokeWidth={1.5} />
                <span>Actuate Sequence ({steps.length})</span>
              </button>
            </div>

            {steps.length === 0 ? (
              <div className="feedback-bar mono">
                Queue empty — click any right-hand sign above or Capture Pose to chain steps.
              </div>
            ) : (
              <div className="seq-list">
                {steps.map((s, idx) => (
                  <div key={`${s.gestureId}-${idx}`} className="seq-row">
                    <span className="pipe-num mono">#{idx + 1}</span>
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <div className="pipe-title" dir="auto">{s.label}</div>
                      <div className="mono muted-text" style={{ fontSize: 10 }}>
                        {s.gestureId ?? "CUSTOM"} · [{s.pose.join(", ")}]%
                      </div>
                    </div>
                    <label className="mono" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10 }}>
                      <span>HOLD</span>
                      <input
                        type="number"
                        min={0}
                        max={5000}
                        value={s.hold_ms}
                        onChange={(e) => updateHold(idx, Number(e.target.value))}
                        style={{ width: 68, padding: "4px 6px", fontSize: 11 }}
                      />
                    </label>
                    <button type="button" className="btn-ghost sm" onClick={() => moveStep(idx, -1)} disabled={idx === 0}>
                      <ArrowUp size={12} strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost sm"
                      onClick={() => moveStep(idx, 1)}
                      disabled={idx === steps.length - 1}
                    >
                      <ArrowDown size={12} strokeWidth={1.5} />
                    </button>
                    <button type="button" className="btn-ghost sm" onClick={() => removeStep(idx)}>
                      <Trash2 size={12} strokeWidth={1.5} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {saved.length > 0 && (
              <div className="presets-inline">
                <span className="presets-label mono">SAVED SEQUENCES (LOCAL)</span>
                <div className="trigger-row">
                  {saved.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      className="btn-chip"
                      onClick={() => {
                        setSeqName(item.name);
                        setSteps(item.steps);
                      }}
                    >
                      <span>{item.name}</span>
                      <span className="chip-sub">{item.steps.length} steps</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {feedback && (
          <div className="feedback-bar mono" role="status">
            {feedback}
          </div>
        )}
      </div>
    </div>
  );
}
