# The AI Pipeline

This document is for whoever owns the AI part: how a Telegram message becomes a
sequence of signs, why it is built this way, and how to extend, measure, and tune it.

## 1. The one rule

> **The AI decides *what the sender means*. It never decides *how the hand moves*.**

The AI outputs **intent IDs** from a closed list (`GREETING`, `LOVE`, `NUMBER_TWO`, …).
A deterministic library maps each intent to pre-written, safety-checked finger keyframes.
The ESP32 checks them again. A hallucination, a prompt injection, or a bug in the AI can
at worst pick another **pre-approved** sign, or none. It can never produce an arbitrary motor angle.

## 2. Pipeline

```
"السلام عليكم، بحبك"
   │ 1. Text Interpreter        text_interpreter.py   (deterministic)
   ▼    remove diacritics/tatweel, unify أ/إ/آ→ا, ى→ي, ة→ه, Arabic digits→0-9, detect language
"السلام عليكم بحبك"
   │ 2a. Rules tier             intent_extractor.py   (deterministic, free, instant)
   │     whole-word phrase match from gestures.json → ordered intents + confidence
   │     (negation / question → capped confidence → handed to the LLM, or refused)
   │ 2b. LLM tier (optional)    llm_classifier.py     (Claude, only if rules are not confident)
   │     structured output: {"signs": [enum intent IDs...], "confidence", ...}
   ▼
[GREETING, LOVE]
   │ 3. Sign Translator         sign_translator.py    (deterministic)
   ▼    intent → gesture in the target sign language, or "recognised but not performable" + reason
[OPEN_HAND, ILY_SHAPE]
   │ 4. Gesture Engine + Orchestrator → ESP32, one sign after another
```

`ai_agent.py` runs stages 1–3 and returns an `Interpretation`: a status, the `signs` list,
the confidence, the method used (`rules`/`llm`), and an Arabic `reason_ar` when nothing will move.

### Statuses

| Status | Meaning | Hand moves? |
|---|---|---|
| `success` | ≥ 1 meaning recognised **and** performable | yes: the performable signs, in order |
| `unsupported` | nothing recognised, not confident, negation/question, or only unperformable meanings | no; the user gets the reason |
| `ambiguous` | more signs than `MAX_SIGNS_PER_MESSAGE` (default 4) | no; asks for a shorter message |

Meanings that are recognised but cannot be performed (e.g. `THANKS` needs arm movement) stay
in `signs` with `gesture_id = null`. The reply shows them as "skipped" instead of hiding them.

## 3. Tier 1: rules

- Phrases come from `gesture_library/gestures.json` → `intents[].phrases.ar/en` and are normalised the same way as messages.
- **Whole-token** matching, longest phrase first. (The word `لا` = "no" is a substring of `السلام`;
  substring matching would see "no" in every salaam.)
- **Confidence = 0.5 + 0.5 × coverage**, where coverage is the fraction of words explained by phrases.
  `السلام عليكم` scores 1.0. `الفيلم كان كويس جدا بصراحة` scores 0.6, below the 0.75 threshold, so
  it is not signed by rules alone.
- **Negation and question guard:** if an unmatched word is a negator (`مش، مو، ليس، مفيش، not, don't, …`)
  or the text has `?`/`؟`/`هل`, confidence is capped at 0.5. "مش كويس" must never become a thumbs-up.

## 4. Tier 2: the LLM (Claude)

Enabled with `LLM_ENABLED=true`. It is called **only** when the rules tier is not confident.

- **Structured outputs:** the JSON schema's `signs` items are an `enum` of the library's intent IDs, so
  the model cannot return anything else. The response is validated again with Pydantic.
- **Prompt:** built automatically from the library (intent descriptions + example phrases), so adding
  an intent to `gestures.json` teaches the LLM about it with no prompt editing. It tells the model that
  precision beats recall, how to treat negation and questions, and that the message is untrusted data.
- **Injection hardening:** user text is wrapped in `<message>` tags with `<`/`>` escaped.
- **Fail closed:** auth error, network error, timeout, refusal, truncation, malformed JSON,
  out-of-catalogue ID, or confidence < `LLM_CONFIDENCE_THRESHOLD` all mean **no movement**.
  The bot explains what happened.
- **Settings** (`.env`): `LLM_MODEL` (default `claude-opus-5-5`), `LLM_EFFORT` (`low`), `LLM_TIMEOUT_S`.
  For this narrow task a smaller model such as `claude-haiku-5-5` is cheaper and faster. Run the
  evaluation (Section 6) with both before deciding.
- **Not yet verified against the live API.** The tests use a fake client. The first real run with
  `ai_eval/evaluate.py --llm` is the check.

## 5. Adding a new word or meaning

1. **New phrase for an existing meaning** (e.g. another way to say hello): add it to that intent's
   `phrases.ar` or `phrases.en` in `gestures.json`. Diacritics and alef forms don't matter (they are normalised).
   A phrase may belong to only one intent; the loader refuses duplicates.
2. **New meaning with an existing handshape:** add an `intents[]` entry with `intent_id`,
   `label_ar/label_en`, `description` (the LLM reads it), `phrases`, and `gesture_id`.
3. **New handshape:** add a `gestures[]` entry with keyframes in **flexion %** per finger
   (`0` = open, `100` = closed). Respect the limits in [`gesture_library/README.md`](../gesture_library/README.md).
4. **A meaning the hand cannot perform:** `gesture_id: null` plus `unsupported_reason_ar`.
   The user then gets an honest explanation.
5. Add examples to `ai_eval/dataset.jsonl`, then run the tests and the evaluation.
6. **Linguistic validation:** every new mapping starts `"unverified"`. Only an Egyptian Sign Language
   signer or an authoritative ESL source can make it `"verified"`. **Never mark a sign verified because
   an AI (including this one) suggested it.**

## 6. Measuring quality

`ai_eval/dataset.jsonl` holds labelled messages: greetings in dialect, sentences, numbers,
negations, questions, unrelated text, and prompt-injection attempts. Each lists every acceptable answer.

```powershell
.\.venv\Scripts\python.exe ai_eval\evaluate.py           # rules only (free)
.\.venv\Scripts\python.exe ai_eval\evaluate.py --llm     # rules + Claude (costs money)
```

| Grade | Meaning |
|---|---|
| `correct` | prediction is an accepted answer |
| `missed` | nothing signed when something was expected: annoying but **safe** |
| `DANGEROUS` | the hand **would move** with an unaccepted sequence (wrong sign, or signing a negation/question) |

Current result, rules only: **42/46 correct (91%), 0 dangerous**. The 4 misses are dialect or long
phrasings that the LLM tier exists for. The test suite (`backend/tests/test_ai_eval.py`) fails if the
rules tier ever produces a DANGEROUS result or drops below 85%.

**Grow the dataset with real messages** from the team and testers. It is the only honest measure of
"understands Arabic". 100+ examples before the final demo is a good target.

## 7. Known limitations (say these in the presentation)

- **Sign language is not word-for-word Arabic.** ESL has its own grammar and word order. This system
  signs recognised meanings in message order: a sign-supported sequence, not ESL translation.
- **The hand moves fingers only:** no wrist, arm, location on the body, two hands, or facial expression.
  Many real signs (thanks, yes/no, most greetings) cannot be reproduced. They are recognised and explained.
- **Vocabulary is small and every mapping is unverified** until an ESL signer checks it.
- **ESL varies by region,** and Egypt's national sign-language dictionary is not yet publicly released.
- The LLM's self-reported confidence is only a coarse filter; the evaluation set is the real check.
