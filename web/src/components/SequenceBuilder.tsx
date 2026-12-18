"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Layers, Play, Plus, Save, Trash2 } from "lucide-react";
import type { GestureItem, SequenceStepInput } from "@/hooks/useHandConsole";

interface SavedSequence {
  name: string;
  steps: SequenceStepInput[];
}

interface SequenceBuilderProps {
  gestures: GestureItem[];
  currentPose: number[];
  busy: boolean;
  onRunSequence: (steps: SequenceStepInput[], name: string) => void;
}

const STORAGE_KEY = "bionic_rh_sequences_v1";

function poseRecordToArray(p?: Record<string, number>): number[] {
  return [p?.thumb ?? 0, p?.index ?? 0, p?.middle ?? 0, p?.ring ?? 0, p?.little ?? 0];
}

export default function SequenceBuilder({
  gestures,
  currentPose,
  busy,
  onRunSequence,
}: SequenceBuilderProps) {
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
  }, []);

  const totalDurationMs = steps.reduce((sum, s) => sum + s.move_ms + s.hold_ms, 0);

  const addGestureStep = (g: GestureItem) => {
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
    const snap = currentPose.map((v) => Math.max(0, Math.min(100, Math.round(v))));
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

  return (
    <section className="section-block">
      <div className="finger-test-head">
        <div className="section-head">
          <span className="section-kicker mono">
            <Layers size={12} strokeWidth={1.5} />
            <span>VOCABULARY // RIGHT-HAND SEQUENCE BUILDER</span>
          </span>
          <h2>ESL Right-Hand Phrase &amp; Sign Sequence Builder</h2>
          <p className="sub">
            Chain up to 12 single right-hand signs or captured finger poses within 20s hardware safety bounds, preview in
            3D, save locally, and actuate sequentially.
          </p>
        </div>

        <div className="finger-test-toolbar">
          <button type="button" className="btn-ghost sm" onClick={captureCurrentPose} disabled={steps.length >= 12}>
            <Plus size={12} strokeWidth={1.5} />
            <span>Capture Current Pose</span>
          </button>
          <button type="button" className="btn-ghost sm" onClick={saveCurrentSequence} disabled={!steps.length}>
            <Save size={12} strokeWidth={1.5} />
            <span>Save Sequence</span>
          </button>
          <button
            type="button"
            className="btn-primary sm"
            disabled={busy || steps.length === 0 || totalDurationMs > 20000}
            onClick={() => onRunSequence(steps, seqName)}
          >
            <Play size={12} strokeWidth={1.5} />
            <span>Actuate Sequence ({steps.length})</span>
          </button>
        </div>
      </div>

      <div className="bento-card">
        <div className="sign-input-row" style={{ alignItems: "center" }}>
          <input
            type="text"
            value={seqName}
            onChange={(e) => setSeqName(e.target.value)}
            placeholder="Sequence name (e.g. Greeting + Agree)"
            style={{ maxWidth: 280 }}
          />
          <label className="mono" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11 }}>
            <span>DEFAULT HOLD (MS)</span>
            <input
              type="number"
              min={0}
              max={5000}
              value={defaultHoldMs}
              onChange={(e) => setDefaultHoldMs(Math.max(0, Math.min(5000, Number(e.target.value) || 0)))}
              style={{ width: 90 }}
            />
          </label>
          <span className="mono badge-soft" style={{ marginLeft: "auto" }}>
            {steps.length}/12 FRAMES · {(totalDurationMs / 1000).toFixed(1)}S / 20.0S MAX
          </span>
        </div>

        <div className="presets-inline">
          <span className="presets-label mono">CLICK TO APPEND RIGHT-HAND SIGN TO SEQUENCE</span>
          <div className="trigger-row">
            {gestures.map((g) => (
              <button
                key={g.gesture_id}
                type="button"
                className="btn-chip"
                disabled={steps.length >= 12}
                onClick={() => addGestureStep(g)}
                title={`Append ${g.name_en}`}
              >
                <Plus size={11} strokeWidth={1.5} />
                <span>{g.name_ar}</span>
                <span className="chip-sub">{g.name_en}</span>
              </button>
            ))}
          </div>
        </div>

        {steps.length === 0 ? (
          <div className="feedback-bar mono">
            Sequence queue empty — click any right-hand sign above or Capture Current Pose to build a phrase.
          </div>
        ) : (
          <div className="seq-list">
            {steps.map((s, idx) => (
              <div key={`${s.gestureId}-${idx}`} className="seq-row">
                <span className="pipe-num mono">#{idx + 1}</span>
                <div style={{ flex: 1, minWidth: 160 }}>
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
                    style={{ width: 72, padding: "4px 6px", fontSize: 11 }}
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
    </section>
  );
}
