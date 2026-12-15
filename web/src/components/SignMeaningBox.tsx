"use client";

import { useState } from "react";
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
  "السلام عليكم و تمام",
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
  onSendMessage,
  onRunGesture,
}: SignMeaningBoxProps) {
  const [text, setText] = useState("");
  const flexionSummary = `T:${Math.round(activePose[0] ?? 0)}%  I:${Math.round(activePose[1] ?? 0)}%  M:${Math.round(activePose[2] ?? 0)}%  R:${Math.round(activePose[3] ?? 0)}%  L:${Math.round(activePose[4] ?? 0)}%`;

  return (
    <div className="sign-box-shell">
      <div className="sign-box">
        <div className="sign-box-header">
          <span className="sign-kicker">DETECTED / ACTIVE SIGN MEANING</span>
          <div className="sign-meta mono">
            <span className="preset-tag">{activeGestureId}</span>
            {confidence !== null && (
              <span className="conf-tag">{Math.round(confidence * 100)}% CONF</span>
            )}
            <span className="method-tag">{methodLabel}</span>
          </div>
        </div>

        <div className="sign-meaning-main" dir="auto">
          {currentSignMeaning}
        </div>

        <div className="sign-subline">
          <span className="mono">{currentGloss}</span>
          <span className="mono cyan-text">{flexionSummary}</span>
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
            placeholder="Type Arabic or English phrase (e.g. السلام عليكم، تمام، بحبك)..."
          />
          <button type="submit" className="btn-primary" disabled={busy}>
            Translate &amp; Actuate
          </button>
        </form>

        <div className="phrase-strip">
          {QUICK_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              className="pill-btn phrase-pill"
              onClick={() => {
                setText(phrase);
                onSendMessage(phrase);
              }}
            >
              {phrase}
            </button>
          ))}
        </div>

        {feedback && (
          <div className="feedback-bar mono" role="status">
            {feedback}
          </div>
        )}
      </div>

      {/* Quick-Test Gesture Presets */}
      <div className="quick-presets">
        <span className="presets-label mono">DIRECT HANDSHAPE PRESETS</span>
        <div className="presets-row">
          {gestures.map((g) => (
            <button
              key={g.gesture_id}
              type="button"
              disabled={busy}
              className={`pill-btn ${activeGestureId === g.gesture_id ? "active" : ""}`}
              onClick={() => onRunGesture(g.gesture_id)}
              title={g.handshape}
            >
              <span>{g.name_ar}</span>
              <span className="pill-sub">{g.name_en}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
