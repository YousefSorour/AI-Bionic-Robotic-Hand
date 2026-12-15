"""Type messages and see what the AI understands - no hardware, no Telegram, nothing moves.

Usage (repo root):
    .venv/Scripts/python tools/try_ai.py          # rules only (offline)
    .venv/Scripts/python tools/try_ai.py --llm    # rules + Claude (needs credentials)
Type a message and press Enter. Ctrl+C or an empty line quits.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai_eval"))

from evaluate import build_agent  # noqa: E402


async def repl(use_llm: bool) -> None:
    agent = build_agent(use_llm)
    print(f"AI pipeline ready (LLM {'ON' if use_llm else 'OFF'}). Type a message:")
    while True:
        try:
            text = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not text:
            break
        r = await agent.interpret(text)
        print(f"  status     : {r.status.value}  (method={r.method}, confidence={r.confidence:.2f})")
        print(f"  normalized : {r.normalized_text}")
        if r.normalized_meaning:
            print(f"  meaning    : {r.normalized_meaning}")
        for i, s in enumerate(r.signs, 1):
            target = s.gesture_id or f"(skipped: {s.reason_ar})"
            print(f"  sign {i}     : {s.intent_id:13} -> {target}")
        if r.reason:
            print(f"  reason     : {r.reason} - {r.reason_ar}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--llm", action="store_true")
    asyncio.run(repl(parser.parse_args().llm))


if __name__ == "__main__":
    main()
