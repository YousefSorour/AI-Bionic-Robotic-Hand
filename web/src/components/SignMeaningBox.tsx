"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Mic, MicOff, Send } from "lucide-react";
import type { GestureItem } from "@/hooks/useHandConsole";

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
}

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
}: SignMeaningBoxProps) {
  const [text, setText] = useState("");
  const [voiceLang, setVoiceLang] = useState<"ar-EG" | "en-US">("ar-EG");
  const [listening, setListening] = useState(false);
  const [voiceHint, setVoiceHint] = useState("");
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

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

  const flexionSummary = `T:${Math.round(activePose[0] ?? 0)}%  I:${Math.round(activePose[1] ?? 0)}%  M:${Math.round(activePose[2] ?? 0)}%  R:${Math.round(activePose[3] ?? 0)}%  L:${Math.round(activePose[4] ?? 0)}%`;
  const displayMeaning = currentSignMeaning?.trim() ? currentSignMeaning : "Awaiting sign input...";

  return (
    <div className="sign-box-shell">
      <span className="cad-crosshair tl" aria-hidden="true">+</span>
      <span className="cad-crosshair tr" aria-hidden="true">+</span>
      <div className={`sign-box ${isExecuting ? "is-executing" : ""}`}>
        <div className="sign-box-header">
          <span className="sign-kicker mono">TRANSLATED SIGN MEANING (RIGHT HAND)</span>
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
            <span className="presets-label mono">RIGHT-HAND VOCABULARY HANDSHAPES ({gestures.length})</span>
            <div className="trigger-row">
              {gestures.map((g) => (
                <button
                  key={g.gesture_id}
                  type="button"
                  disabled={busy}
                  className={`btn-chip ${activeGestureId === g.gesture_id ? "active" : ""}`}
                  onClick={() => onRunGesture(g.gesture_id)}
                  title={`${g.handshape} (${g.linguistic_validation})`}
                >
                  <span>{g.name_ar}</span>
                  <span className="chip-sub">{g.name_en}</span>
                </button>
              ))}
            </div>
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
