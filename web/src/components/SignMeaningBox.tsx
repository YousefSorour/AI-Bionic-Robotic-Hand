"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Send } from "lucide-react";
import type { GestureItem } from "@/hooks/useHandConsole";

interface SignMeaningBoxProps {
  currentSignMeaning: string;
  currentGloss: string;
  activeGestureId: string;
  confidence: number | null;
  methodLabel: string;
  activePose: number[];
  gestures: GestureItem[];
  feedback: string;
  busy: boolean;
  isExecuting?: boolean;
  onSendMessage: (text: string) => void;
  onRunGesture: (gestureId: string) => void;
}

const QUICK_PHRASES = [
  "السلام عليكم",
  "تمام",
  "بحبك",
  "واحد",
  "اثنين",
  "ثلاثة",
  "أربعة",
  "خمسة",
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
  feedback,
  busy,
  isExecuting = false,
  onSendMessage,
  onRunGesture,
}: SignMeaningBoxProps) {
  const [text, setText] = useState("");
  const flexionSummary = `T:${Math.round(activePose[0] ?? 0)}%  I:${Math.round(activePose[1] ?? 0)}%  M:${Math.round(activePose[2] ?? 0)}%  R:${Math.round(activePose[3] ?? 0)}%  L:${Math.round(activePose[4] ?? 0)}%`;
  const displayMeaning = currentSignMeaning?.trim() ? currentSignMeaning : "Awaiting sign input...";

  return (
    <div className="sign-box-shell">
      <span className="cad-crosshair tl" aria-hidden="true">+</span>
      <span className="cad-crosshair tr" aria-hidden="true">+</span>
      <div className={`sign-box ${isExecuting ? "is-executing" : ""}`}>
        <div className="sign-box-header">
          <span className="sign-kicker mono">TRANSLATED SIGN MEANING</span>
          <div className="sign-meta mono">
            {isExecuting && <span className="meta-tag accent">EXECUTING</span>}
            <span className="meta-tag accent">{activeGestureId}</span>
            {confidence !== null && (
              <span className="meta-tag">{Math.round(confidence * 100)}% CONF</span>
            )}
            <span className="meta-tag muted">{isExecuting ? "ACTIVE" : methodLabel}</span>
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
            placeholder="Input Arabic or English phrase (e.g. السلام عليكم، تمام، بحبك)..."
          />
          <button type="submit" className="btn-primary" disabled={busy}>
            <Send size={14} strokeWidth={1.5} />
            <span>Actuate</span>
          </button>
        </form>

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
            <span className="presets-label mono">HANDSHAPE TRIGGERS</span>
            <div className="trigger-row">
              {gestures.map((g) => (
                <button
                  key={g.gesture_id}
                  type="button"
                  disabled={busy}
                  className={`btn-chip ${activeGestureId === g.gesture_id ? "active" : ""}`}
                  onClick={() => onRunGesture(g.gesture_id)}
                  title={g.handshape}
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
