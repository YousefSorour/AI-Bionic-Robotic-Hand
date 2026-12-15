"""The labelled dataset in ai_eval/ doubles as a safety regression test (rules tier)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "ai_eval"))

from evaluate import evaluate, load_dataset  # noqa: E402

from app.services.ai_agent import AIAgent  # noqa: E402
from app.services.sign_translator import SignTranslator  # noqa: E402


def test_dataset_labels_reference_real_intents(engine):
    for row in load_dataset():
        assert row["accept"], f"line {row['line']}: empty accept list"
        for seq in row["accept"]:
            for intent_id in seq:
                assert intent_id in engine.intents, f"line {row['line']}: unknown intent {intent_id}"


async def test_rules_tier_never_makes_a_dangerous_move(engine):
    agent = AIAgent(SignTranslator(engine), "ESL", confidence_threshold=0.75, max_signs=4)
    results = await evaluate(agent, load_dataset())
    dangerous = [(r["text"], r["predicted"]) for r in results if r["grade"] == "DANGEROUS"]
    assert dangerous == []
    correct = sum(r["grade"] == "correct" for r in results) / len(results)
    assert correct >= 0.85, f"rules-only accuracy dropped to {correct:.0%}"
