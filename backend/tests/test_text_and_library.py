import json

import pytest

from app.schemas.device import Frame
from app.services.gesture_engine import (
    CommandValidationError,
    GestureEngine,
    GestureLibraryError,
    validate_frames,
)
from app.services.intent_extractor import RuleIntentMatcher
from app.services.text_interpreter import detect_language, interpret_text, normalize


# ----------------------------------------------------------- text interpreter
@pytest.mark.parametrize(
    "raw, expected",
    [
        ("السَّلامُ عَلَيْكُمْ", "السلام عليكم"),  # diacritics removed
        ("أهلاً", "اهلا"),  # alef forms + tanween
        ("خمسة", "خمسه"),  # taa marbuta
        ("شـــكرا!!", "شكرا"),  # tatweel + punctuation
        ("١٢٣", "123"),  # Arabic-Indic digits
        ("  Hello,   WORLD ", "hello world"),
    ],
)
def test_normalize(raw, expected):
    assert normalize(raw) == expected


def test_detect_language():
    assert detect_language("السلام عليكم") == "ar"
    assert detect_language("hello") == "en"
    assert detect_language("123 !!") == "unknown"


# --------------------------------------------------------------- the library
def test_real_library_loads_and_is_consistent(engine: GestureEngine):
    assert engine.actuator_keys == ["thumb", "index", "middle", "ring", "little"]
    for intent in engine.intents.values():
        if intent.gesture_id is not None:
            assert intent.gesture_id in engine.gestures


def test_no_gesture_claims_linguistic_verification(engine: GestureEngine):
    # Guard against someone flipping "verified" without a source.
    for g in engine.gestures.values():
        if g.linguistic_validation.status == "verified":
            assert g.linguistic_validation.source and g.linguistic_validation.verified_by


def test_library_rejects_unknown_gesture_reference(tmp_path, settings, limits):
    raw = json.loads(settings.gesture_library_path.read_text(encoding="utf-8"))
    raw["intents"][0]["gesture_id"] = "DOES_NOT_EXIST"
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(GestureLibraryError, match="unknown gesture"):
        GestureEngine.from_file(path, limits)


def test_library_rejects_out_of_range_pose(tmp_path, settings, limits):
    raw = json.loads(settings.gesture_library_path.read_text(encoding="utf-8"))
    raw["gestures"][0]["keyframes"][0]["pose"]["thumb"] = 150
    path = tmp_path / "bad.json"
    path.write_text(json.dumps(raw, ensure_ascii=False), encoding="utf-8")
    with pytest.raises(GestureLibraryError):
        GestureEngine.from_file(path, limits)


def test_library_rejects_phrase_under_two_intents(engine):
    intents = list(engine.intents.values())
    clash = intents[1].model_copy(update={"phrases": intents[0].phrases})
    with pytest.raises(ValueError, match="listed under both"):
        RuleIntentMatcher([intents[0], clash])


# -------------------------------------------------------- motion validation
def f(p, move=800, hold=0):
    return Frame(p=p, move_ms=move, hold_ms=hold)


Z = [0, 0, 0, 0, 0]


def test_valid_frames_pass(limits):
    validate_frames([f([0, 0, 100, 100, 100]), f([100, 0, 100, 100, 100], hold=1000)], Z, limits)


@pytest.mark.parametrize(
    "frames, match",
    [
        ([], "frame count"),
        ([f([0, 0, 0])], "expected 5 positions"),
        ([f([0, 0, 0, 0, 101])], "not in 0..100"),
        ([f([0, 0, 0, 0, -1])], "not in 0..100"),
        ([f([0, 0, 50, 0, 0], move=100)], "move_ms"),
        ([f(Z, hold=999_999)], "hold_ms"),
        ([f([100] * 5, move=400)], "speed limit"),  # 100% in 400 ms < 500 ms minimum (MG995R)
        ([f([50, 0, 0, 0, 0], move=200)], "speed limit"),  # 50% needs >= 250 ms
        ([f(Z, move=5000, hold=5000)] * 3, "total duration"),
        ([f(Z)] * 13, "frame count"),
    ],
)
def test_invalid_frames_rejected(limits, frames, match):
    with pytest.raises(CommandValidationError, match=match):
        validate_frames(frames, Z, limits)


def test_command_id_is_deterministic(engine):
    a = engine.build_command("FIST", "tg-1-2")
    b = engine.build_command("FIST", "tg-1-2")
    c = engine.build_command("FIST", "tg-1-3")
    d = engine.build_command("OPEN_HAND", "tg-1-2")
    assert a.command_id == b.command_id != c.command_id
    assert d.command_id != a.command_id  # same request, different gesture -> different id
    assert len(a.command_id) <= 40


def test_build_command_unknown_gesture(engine):
    with pytest.raises(CommandValidationError):
        engine.build_command("NOPE", "r1")
