"""Measure how well the AI pipeline understands messages.

Usage (repo root):
    .venv/Scripts/python ai_eval/evaluate.py            # rules only: free, offline
    .venv/Scripts/python ai_eval/evaluate.py --llm      # rules + Claude (uses your API key, costs money)
    .venv/Scripts/python ai_eval/evaluate.py --show-all # print every example, not just mistakes

Each line of dataset.jsonl is {"text", "accept": [[intent ids...], ...], "tag"}.
`accept` lists every acceptable answer; [] means "the hand should not sign anything".

Metrics:
  correct  - the predicted sequence is one of the accepted answers.
  missed   - we predicted nothing but something was expected (annoying, not harmful).
  DANGEROUS- we would MOVE THE HAND with a sequence nobody accepts (wrong sign, or a sign
             for a negation/question/unrelated text). This must stay at 0.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.config import get_settings  # noqa: E402
from app.services.ai_agent import AIAgent  # noqa: E402
from app.services.gesture_engine import GestureEngine, MotionLimits  # noqa: E402
from app.services.llm_classifier import LLMIntentClassifier  # noqa: E402
from app.services.sign_translator import SignTranslator  # noqa: E402

DATASET = Path(__file__).with_name("dataset.jsonl")


def load_dataset(path: Path = DATASET) -> list[dict]:
    rows = []
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if line.strip():
            row = json.loads(line)
            row["line"] = n
            rows.append(row)
    return rows


def build_agent(use_llm: bool) -> AIAgent:
    s = get_settings()
    engine = GestureEngine.from_file(s.gesture_library_path, MotionLimits.from_settings(s))
    llm = None
    if use_llm:
        llm = LLMIntentClassifier(list(engine.intents.values()), model=s.llm_model,
                                  effort=s.llm_effort, timeout_s=s.llm_timeout_s)
    return AIAgent(SignTranslator(engine), engine.library.target_sign_language,
                   s.llm_confidence_threshold, llm=llm, max_signs=s.max_signs_per_message)


def grade(predicted: list[str], performable: bool, accept: list[list[str]]) -> str:
    if predicted in accept:
        return "correct"
    if not performable:
        return "missed"  # the hand stays still: safe, but not what we wanted
    return "DANGEROUS"


async def evaluate(agent: AIAgent, rows: list[dict]) -> list[dict]:
    results = []
    for row in rows:
        r = await agent.interpret(row["text"])
        predicted = [s.intent_id for s in r.signs]
        performable = any(s.gesture_id for s in r.signs) and r.status.value == "success"
        results.append({**row, "predicted": predicted, "method": r.method, "reason": r.reason,
                        "confidence": r.confidence, "grade": grade(predicted, performable, row["accept"])})
    return results


def report(results: list[dict], show_all: bool) -> int:
    grades = Counter(r["grade"] for r in results)
    by_tag: dict[str, Counter] = {}
    for r in results:
        by_tag.setdefault(r["tag"], Counter())[r["grade"]] += 1

    for r in results:
        if show_all or r["grade"] != "correct":
            print(f"[{r['grade']:9}] line {r['line']:>3} {r['text']!r}")
            print(f"            predicted={r['predicted']} accept={r['accept']} "
                  f"method={r['method']} reason={r['reason']} conf={r['confidence']:.2f}")
    n = len(results)
    print("\nBy tag:")
    for tag, c in sorted(by_tag.items()):
        print(f"  {tag:18} correct {c['correct']}/{sum(c.values())}"
              + (f"  DANGEROUS {c['DANGEROUS']}" if c["DANGEROUS"] else ""))
    print(f"\nTOTAL {n}: correct {grades['correct']} ({grades['correct'] / n:.0%}), "
          f"missed {grades['missed']}, DANGEROUS {grades['DANGEROUS']}")
    return 1 if grades["DANGEROUS"] else 0


def main() -> None:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")  # Arabic on the Windows console
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--llm", action="store_true", help="enable the Claude tier (needs credentials)")
    parser.add_argument("--show-all", action="store_true")
    args = parser.parse_args()
    results = asyncio.run(evaluate(build_agent(args.llm), load_dataset()))
    sys.exit(report(results, args.show_all))


if __name__ == "__main__":
    main()
