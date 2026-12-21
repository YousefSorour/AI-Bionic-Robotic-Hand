"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowDown, ArrowUp, Languages, Layers, Mic, MicOff, Play, Plus, Save, Send, Trash2, Zap } from "lucide-react";
import type { GestureItem, SequenceStepInput } from "@/hooks/useHandConsole";
import type { CatalogStats, TranslationAnalysis } from "@/lib/types";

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
  catalogStats?: CatalogStats;
  feedback: string;
  busy: boolean;
  isExecuting?: boolean;
  translation?: TranslationAnalysis | null;
  translating?: boolean;
  onSendMessage: (text: string) => void;
  onTranslateSentence?: (text: string) => void;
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
  catalogStats,
  feedback,
  busy,
  isExecuting = false,
  translation = null,
  translating = false,
  onSendMessage,
  onTranslateSentence,
  onRunGesture,
  onRunSequence,
}: SignMeaningBoxProps) {
  const [text, setText] = useState("");
  const [voiceLang, setVoiceLang] = useState<"ar-EG" | "en-US">("ar-EG");
  const [listening, setListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  // Unified vocabulary mode: Instant single actuation vs Literal Translate vs Sequence Builder
  const [vocabMode, setVocabMode] = useState<"instant" | "translate" | "sequence">("instant");
  const [segOverrides, setSegOverrides] = useState<Record<number, string>>({});
  const [seqName, setSeqName] = useState("My Right-Hand Phrase");
  const [steps, setSteps] = useState<SequenceStepInput[]>([]);
  const [saved, setSaved] = useState<SavedSequence[]>([]);
  const [defaultHoldMs, setDefaultHoldMs] = useState(1100);

  const gesturesById = useMemo(() => new Map(gestures.map((g) => [g.gesture_id, g])), [gestures]);

  const submitCurrentInput = (phrase: string) => {
    const cleaned = phrase.trim();
    if (!cleaned) return;
    if (vocabMode === "translate" && onTranslateSentence) {
      setSegOverrides({});
      onTranslateSentence(cleaned);
    } else {
      onSendMessage(cleaned);
    }
  };

  const translatedSteps = useMemo<SequenceStepInput[]>(() => {
    if (!translation) return [];
    const out: SequenceStepInput[] = [];
    translation.segments.forEach((seg, idx) => {
      if (out.length >= 12) return;
      const overrideId = segOverrides[idx];
      if (overrideId) {
        const g = gesturesById.get(overrideId);
        if (!g) return;
        out.push({
          gestureId: g.gesture_id,
          label: `${seg.source_text} → ${g.name_ar} (${g.name_en})`,
          pose: poseRecordToArray(g.target_pose),
          move_ms: 700,
          hold_ms: defaultHoldMs,
        });
        return;
      }
      const chosenId = seg.gesture_id || seg.alternative_gesture_id;
      if (!chosenId) return;
      if (seg.frames && seg.frames.length > 0) {
        for (const frame of seg.frames) {
          if (out.length >= 12) break;
          out.push({
            gestureId: chosenId,
            label: `${seg.source_text} → ${seg.meaning_ar}`,
            pose: frame.p,
            move_ms: frame.move_ms,
            hold_ms: frame.hold_ms,
          });
        }
        return;
      }
      const g = gesturesById.get(chosenId);
      if (!g) return;
      out.push({
        gestureId: g.gesture_id,
        label: `${seg.source_text} → ${g.name_ar} (${g.name_en})`,
        pose: poseRecordToArray(g.target_pose),
        move_ms: 700,
        hold_ms: defaultHoldMs,
      });
    });
    return out;
  }, [defaultHoldMs, gesturesById, segOverrides, translation]);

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
        submitCurrentInput(cleaned);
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
    if (vocabMode !== "sequence") {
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
            submitCurrentInput(text);
          }}
        >
          <input
            type="text"
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              vocabMode === "translate"
                ? "Type any sentence to translate word-by-word (e.g. السلام عليكم أنا موافق أو عايز مساعدة)..."
                : "Speak or type Arabic/English (e.g. السلام عليكم، موافق، اتصل بي)..."
            }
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
            disabled={busy || translating}
            title="Voice-to-Sign Microphone"
          >
            {listening ? <MicOff size={14} strokeWidth={1.5} /> : <Mic size={14} strokeWidth={1.5} />}
            <span>{listening ? "Stop" : "Speak"}</span>
          </button>
          <button type="submit" className="btn-primary" disabled={busy || translating}>
            {vocabMode === "translate" ? <Languages size={14} strokeWidth={1.5} /> : <Send size={14} strokeWidth={1.5} />}
            <span>{vocabMode === "translate" ? (translating ? "Translating..." : "Translate") : "Actuate"}</span>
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
              disabled={busy || translating}
              onClick={() => {
                setText(phrase);
                submitCurrentInput(phrase);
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
                {vocabMode === "instant"
                  ? "CLICK TO ACTUATE"
                  : vocabMode === "translate"
                    ? "LITERAL TRANSLATE & GAP ANALYZER"
                    : "CLICK TO APPEND TO SEQUENCE"}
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
                  className={`btn-chip sm ${vocabMode === "translate" ? "active" : ""}`}
                  onClick={() => setVocabMode("translate")}
                >
                  <Languages size={11} strokeWidth={1.5} />
                  <span className="mono">Translate</span>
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
                  className={`btn-chip ${vocabMode !== "sequence" && activeGestureId === g.gesture_id ? "active" : ""}`}
                  onClick={() => handleVocabChipClick(g)}
                  title={
                    vocabMode === "sequence"
                      ? `Append ${g.name_en} to sequence`
                      : `Actuate ${g.name_en} (${g.handshape})`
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

        {vocabMode === "translate" && (
          <div className="translate-panel">
            <div className="trigger-row">
              {[
                "السلام عليكم أنا موافق اتصل بي",
                "أنا بحبك وعايز كتاب",
                "صقف بإيديك الاتنين",
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="btn-ghost sm"
                  disabled={translating}
                  onClick={() => {
                    setText(sample);
                    setSegOverrides({});
                    onTranslateSentence?.(sample);
                  }}
                >
                  <Languages size={11} strokeWidth={1.5} />
                  <span dir="auto">{sample}</span>
                </button>
              ))}
            </div>

            {!translation && !translating && (
              <div className="feedback-bar mono">
                Enter any Arabic or English sentence above and press Translate to query{" "}
                {catalogStats?.source === "supabase_remote"
                  ? `Supabase Remote DB (${catalogStats.total_signs} right-hand entries)`
                  : `${gestures.length} core right-hand signs`}
                , map words, inspect missing vocabulary, view substitutes, and detect two-hand/arm limits.
              </div>
            )}

            {translating && (
              <div className="feedback-bar mono">
                Querying Supabase catalog &amp; analyzing sentence for single right hand...
              </div>
            )}

            {translation && !translating && (
              <>
                <div className={`translate-summary-card status-${translation.overall_status}`}>
                  <div className="translate-seg-top mono" style={{ fontSize: 11 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="meta-tag accent">
                        {translation.overall_status.toUpperCase()}
                      </span>
                      <span className="meta-tag muted">
                        {translation.catalog_source === "supabase_remote"
                          ? `SUPABASE DB (${translation.catalog_total_signs ?? catalogStats?.total_signs ?? "?"})`
                          : "LOCAL CACHE"}
                      </span>
                    </div>
                    <span className="meta-tag muted">
                      {translation.method === "llm"
                        ? `LLM:${(translation.llm_provider ?? "AI").toUpperCase()}`
                        : "LEXICAL RULES"}
                    </span>
                  </div>
                  <div dir="auto" style={{ fontWeight: 600, fontSize: 14 }}>
                    {translation.summary_ar}
                  </div>
                  <div className="muted-text" style={{ fontSize: 12 }}>
                    {translation.summary_en}
                  </div>
                </div>

                {translation.hardware_blockers.length > 0 && (
                  <div className="translate-blocker-box" dir="auto">
                    <AlertTriangle size={15} strokeWidth={1.6} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>عوائق الهاردوير (يد يمنى واحدة 5-DoF):</strong>{" "}
                      {translation.hardware_blockers.join(" · ")}
                    </div>
                  </div>
                )}

                {translation.missing_vocabulary.length > 0 && (
                  <div className="feedback-bar mono" dir="auto">
                    MISSING VOCABULARY: {translation.missing_vocabulary.join(" · ")}
                  </div>
                )}

                <div className="translate-seg-list">
                  {translation.segments.map((seg, idx) => {
                    const overrideId = segOverrides[idx];
                    const effectiveId = overrideId || seg.gesture_id || seg.alternative_gesture_id;
                    const g = effectiveId ? gesturesById.get(effectiveId) : undefined;
                    const remoteFrames = !overrideId && seg.frames && seg.frames.length > 0 ? seg.frames : null;
                    const poseArr = g
                      ? poseRecordToArray(g.target_pose)
                      : remoteFrames
                        ? remoteFrames[0].p
                        : null;
                    const statusBadge =
                      seg.status === "exact"
                        ? "EXACT"
                        : seg.status === "substitute"
                          ? "SUBSTITUTE"
                          : seg.status === "untranslatable_hardware"
                            ? seg.limitation === "two_hands"
                              ? "NEEDS 2 HANDS"
                              : "ARM/FACE MOTION"
                            : "MISSING VOCAB";

                    return (
                      <div key={`${seg.source_text}-${idx}`} className="translate-seg-row">
                        <div className="translate-seg-top">
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong dir="auto" style={{ fontSize: 13 }}>{seg.source_text}</strong>
                            <span className="muted-text" dir="auto" style={{ fontSize: 12 }}>
                              ({seg.meaning_ar})
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {seg.source === "supabase_remote" && !overrideId && (
                              <span className="meta-tag mono muted">SUPABASE</span>
                            )}
                            <span className={`meta-tag mono ${effectiveId ? "accent" : "muted"}`}>
                              {statusBadge}
                            </span>
                          </div>
                        </div>

                        <div dir="auto" style={{ fontSize: 12 }} className="muted-text">
                          {seg.reason_ar || seg.reason_en}
                        </div>

                        <div className="translate-seg-actions">
                          {effectiveId && poseArr && (
                            <button
                              type="button"
                              className="btn-chip sm"
                              disabled={busy}
                              onClick={() => {
                                if (g) {
                                  onRunGesture(g.gesture_id);
                                } else if (remoteFrames) {
                                  onRunSequence(
                                    remoteFrames.map((fr) => ({
                                      gestureId: effectiveId,
                                      label: `${seg.source_text} → ${seg.meaning_ar}`,
                                      pose: fr.p,
                                      move_ms: fr.move_ms,
                                      hold_ms: fr.hold_ms,
                                    })),
                                    effectiveId
                                  );
                                }
                              }}
                            >
                              <Play size={10} strokeWidth={1.5} />
                              <span>{g ? g.name_ar : seg.meaning_ar}</span>
                              <span className="chip-sub mono">
                                {effectiveId} [{poseArr.join(",")}]%
                                {remoteFrames && remoteFrames.length > 1 ? ` · ${remoteFrames.length}f` : ""}
                              </span>
                            </button>
                          )}

                          {(seg.status === "substitute" || seg.status === "missing_vocab") && (
                            <select
                              className="translate-select"
                              aria-label={`Select substitute gesture for ${seg.source_text}`}
                              value={segOverrides[idx] ?? seg.alternative_gesture_id ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSegOverrides((prev) => ({ ...prev, [idx]: val }));
                              }}
                            >
                              <option value="">-- Pick custom right-hand gesture --</option>
                              {gestures.map((opt) => (
                                <option key={opt.gesture_id} value={opt.gesture_id}>
                                  {opt.name_ar} — {opt.name_en} ({opt.gesture_id})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {translatedSteps.length > 0 && (
                  <div className="seq-toolbar-row">
                    <button
                      type="button"
                      className="btn-ghost sm"
                      onClick={() => {
                        setSeqName(translation.original_text.slice(0, 32) || "Translated Sequence");
                        setSteps(translatedSteps);
                        setVocabMode("sequence");
                      }}
                    >
                      <Layers size={12} strokeWidth={1.5} />
                      <span>Load into Sequence ({translatedSteps.length})</span>
                    </button>
                    <button
                      type="button"
                      className="btn-primary sm"
                      style={{ marginLeft: "auto" }}
                      disabled={busy}
                      onClick={() =>
                        onRunSequence(
                          translatedSteps,
                          translation.original_text.slice(0, 32) || "TRANSLATED_SEQ"
                        )
                      }
                    >
                      <Play size={12} strokeWidth={1.5} />
                      <span>Actuate Translated Sequence ({translatedSteps.length})</span>
                    </button>
                  </div>
                )}
              </>
            )}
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
