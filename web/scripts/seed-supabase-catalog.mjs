import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(__dirname, "..");

function loadEnvLocal() {
  const envPath = resolve(webDir, ".env.local");
  const raw = readFileSync(envPath, "utf8");
  const map = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    map[k] = v;
  }
  return map;
}

const env = loadEnvLocal();
const SUPABASE_KV_URL = (process.env.SUPABASE_KV_URL || env.SUPABASE_KV_URL || "").trim();
const SUPABASE_KV_SECRET = (process.env.SUPABASE_KV_SECRET || env.SUPABASE_KV_SECRET || "").trim();

if (!SUPABASE_KV_URL || !SUPABASE_KV_SECRET) {
  console.error("Missing SUPABASE_KV_URL or SUPABASE_KV_SECRET in environment / web/.env.local");
  process.exit(1);
}

const baseLib = JSON.parse(readFileSync(resolve(webDir, "src/data/gestures.json"), "utf8"));
const ACTUATOR_KEYS = baseLib.actuators.map((a) => a.key);

// Build intent keyword lookup from gestures.json so core shapes carry full phrase keywords
const intentKeywordsByGesture = new Map();
for (const intent of baseLib.intents) {
  if (!intent.gesture_id) continue;
  const list = intentKeywordsByGesture.get(intent.gesture_id) || [];
  list.push(...intent.phrases.ar, ...intent.phrases.en, intent.label_ar, intent.label_en);
  intentKeywordsByGesture.set(intent.gesture_id, list);
}

const coreEntries = baseLib.gestures.map((g) => {
  const kw = new Set([
    g.gesture_id.toLowerCase(),
    g.name_ar.toLowerCase(),
    g.name_en.toLowerCase(),
    ...(intentKeywordsByGesture.get(g.gesture_id) || []).map((s) => String(s).toLowerCase()),
  ]);
  return {
    sign_id: g.gesture_id,
    category: "handshape",
    name_ar: g.name_ar,
    name_en: g.name_en,
    hand_requirement: g.keyframes.length > 1 ? "right_hand_sequence" : "right_hand_static",
    can_execute: true,
    handshape_summary: g.handshape,
    keywords: [...kw],
    frames: g.keyframes.map((kf) => ({
      p: ACTUATOR_KEYS.map((k) => kf.pose[k] ?? 0),
      move_ms: kf.move_ms,
      hold_ms: kf.hold_ms,
    })),
    alternative_sign_id: null,
    limitation_note_ar: g.mechanical_validation?.notes ?? null,
    limitation_note_en: null,
  };
});

const f = (p, move_ms = 700, hold_ms = 1600) => ({ p, move_ms, hold_ms });

const numberEntries = [
  {
    sign_id: "NUMBER_ZERO_RH",
    category: "number",
    name_ar: "صفر / توقف",
    name_en: "Number 0 / Stop",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Closed fist [100,100,100,100,100]",
    keywords: ["0", "صفر", "zero", "توقف", "قف", "اقف", "stop"],
    frames: [f([100, 100, 100, 100, 100])],
  },
  {
    sign_id: "NUMBER_ONE_RH",
    category: "number",
    name_ar: "رقم 1",
    name_en: "Number 1",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index extended [100,0,100,100,100]",
    keywords: ["1", "واحد", "one", "الاول", "أول"],
    frames: [f([100, 0, 100, 100, 100])],
  },
  {
    sign_id: "NUMBER_TWO_RH",
    category: "number",
    name_ar: "رقم 2",
    name_en: "Number 2",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index & middle extended [100,0,0,100,100]",
    keywords: ["2", "اتنين", "اثنين", "اثنان", "two", "تاني", "ثاني"],
    frames: [f([100, 0, 0, 100, 100])],
  },
  {
    sign_id: "NUMBER_THREE_RH",
    category: "number",
    name_ar: "رقم 3",
    name_en: "Number 3",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index, middle & ring extended [100,0,0,0,100]",
    keywords: ["3", "تلاته", "ثلاثه", "ثلاثة", "تلاتة", "three"],
    frames: [f([100, 0, 0, 0, 100])],
  },
  {
    sign_id: "NUMBER_FOUR_RH",
    category: "number",
    name_ar: "رقم 4",
    name_en: "Number 4",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Four fingers extended [100,0,0,0,0]",
    keywords: ["4", "اربعه", "أربعة", "اربعة", "four"],
    frames: [f([100, 0, 0, 0, 0])],
  },
  {
    sign_id: "NUMBER_FIVE_RH",
    category: "number",
    name_ar: "رقم 5",
    name_en: "Number 5",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "All five digits open [0,0,0,0,0]",
    keywords: ["5", "خمسه", "خمسة", "five"],
    frames: [f([0, 0, 0, 0, 0])],
  },
  {
    sign_id: "NUM_SIX_RH",
    category: "number",
    name_ar: "رقم 6",
    name_en: "Number 6",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & pinky pinch [50,0,0,0,50]",
    keywords: ["6", "سته", "ستة", "six"],
    frames: [f([50, 0, 0, 0, 50])],
  },
  {
    sign_id: "NUM_SEVEN_RH",
    category: "number",
    name_ar: "رقم 7",
    name_en: "Number 7",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & ring pinch [50,0,0,50,0]",
    keywords: ["7", "سبعه", "سبعة", "seven"],
    frames: [f([50, 0, 0, 50, 0])],
  },
  {
    sign_id: "NUM_EIGHT_RH",
    category: "number",
    name_ar: "رقم 8",
    name_en: "Number 8",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & middle pinch [50,0,50,0,0]",
    keywords: ["8", "تمانيه", "تمانية", "ثمانيه", "ثمانية", "eight"],
    frames: [f([50, 0, 50, 0, 0])],
  },
  {
    sign_id: "NUMBER_NINE_RH",
    category: "number",
    name_ar: "رقم 9",
    name_en: "Number 9",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & index pinch [50,50,0,0,0]",
    keywords: ["9", "تسعه", "تسعة", "nine"],
    frames: [f([50, 50, 0, 0, 0])],
  },
  {
    sign_id: "NUMBER_TEN_RH",
    category: "number",
    name_ar: "رقم 10 (تسلسل 1 ثم 0)",
    name_en: "Number 10 (Sequential 1 -> 0)",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "Sequential 1 [100,0,100,100,100] -> 0 [100,100,100,100,100]",
    keywords: ["10", "عشره", "عشرة", "ten"],
    frames: [f([100, 0, 100, 100, 100], 600, 900), f([100, 100, 100, 100, 100], 600, 1100)],
    limitation_note_ar: "تمثيل رقم 10 بتسلسل رقم 1 ثم 0 لأن اهتزاز الإبهام السريع يحتاج معصم.",
    limitation_note_en: "Sequential 1 -> 0 representation without wrist shake.",
  },
];

const phraseEntries = [
  {
    sign_id: "COME_HERE_CURL",
    category: "phrase",
    name_ar: "تعال / قرّب",
    name_en: "Come here",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "Index beckoning curl sequence",
    keywords: ["تعال", "تعالى", "قرب", "تعالي", "come", "come here", "beckon"],
    frames: [
      f([100, 0, 100, 100, 100], 600, 400),
      f([100, 100, 100, 100, 100], 550, 350),
      f([100, 0, 100, 100, 100], 550, 400),
      f([100, 100, 100, 100, 100], 550, 500),
    ],
  },
  {
    sign_id: "BECKON_ALL",
    category: "phrase",
    name_ar: "تعالوا / يلا",
    name_en: "Come all / Gather",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "All fingers open -> curved -> fist wave",
    keywords: ["تعالوا", "يلا", "هيا", "gather", "let us go", "all come"],
    frames: [
      f([0, 0, 0, 0, 0], 600, 350),
      f([50, 100, 100, 100, 100], 600, 400),
      f([0, 0, 0, 0, 0], 600, 350),
    ],
  },
  {
    sign_id: "WAIT_PALM",
    category: "word",
    name_ar: "انتظر / استنى",
    name_en: "Wait / Hold on",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Open upright palm [0,0,0,0,0]",
    keywords: ["انتظر", "استنى", "استني", "لحظه", "لحظة", "ثانيه", "ثانية", "wait", "hold on", "pause"],
    frames: [f([0, 0, 0, 0, 0], 700, 2000)],
    limitation_note_ar: "تعتمد على تثبيت الكف المفتوح أمام المستخدم.",
    limitation_note_en: "Static open palm wait sign.",
  },
  {
    sign_id: "GRAB_CLAW",
    category: "word",
    name_ar: "امسك / خُد",
    name_en: "Grab / Take",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "Open -> half claw -> closed fist",
    keywords: ["امسك", "خد", "خذ", "اقبض", "grab", "take", "catch", "hold this"],
    frames: [
      f([0, 0, 0, 0, 0], 550, 250),
      f([50, 50, 50, 50, 50], 550, 250),
      f([100, 100, 100, 100, 100], 550, 1200),
    ],
  },
  {
    sign_id: "MONEY_CASH",
    category: "word",
    name_ar: "فلوس / نقود",
    name_en: "Money / Cash",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "Thumb-index-middle money rub pulses",
    keywords: ["فلوس", "نقود", "مال", "مصاري", "حساب", "سعر", "بكام", "money", "cash", "price", "pay"],
    frames: [
      f([50, 50, 50, 100, 100], 600, 300),
      f([0, 0, 0, 100, 100], 550, 250),
      f([50, 50, 50, 100, 100], 550, 900),
    ],
    limitation_note_ar: "تقريب لحركة فرك الإبهام والسبابة والوسطى للإشارة للمال.",
    limitation_note_en: "Approximation of thumb-index-middle money rub gesture.",
  },
  {
    sign_id: "VICTORY_PEACE",
    category: "word",
    name_ar: "سلام / نصر",
    name_en: "Peace / Victory",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index & middle V-shape [100,0,0,100,100]",
    keywords: ["نصر", "انتصار", "فوز", "victory", "peace", "win", "فيكتوري"],
    frames: [f([100, 0, 0, 100, 100])],
    limitation_note_ar: "لا يوجد محرك لتباعد الإصبعين جانبياً لذا تبدو علامة V متوازية.",
    limitation_note_en: "No lateral abduction motor; index and middle stay parallel.",
  },
  {
    sign_id: "RELAX_CHILL",
    category: "word",
    name_ar: "هدّي / استرخي",
    name_en: "Relax / Calm down",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & pinky Y/Shaka [0,100,100,100,0]",
    keywords: ["هدي", "اهدى", "روق", "استرخي", "عادي", "relax", "calm", "chill"],
    frames: [f([0, 100, 100, 100, 0])],
  },
  {
    sign_id: "THREE_ALT_THUMB",
    category: "word",
    name_ar: "ثلاثة (بديل الإبهام)",
    name_en: "Three (Thumb+Index+Middle)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb, index & middle open [0,0,0,100,100]",
    keywords: ["ثلاثه بديل", "asl 3", "german 3", "alt three"],
    frames: [f([0, 0, 0, 100, 100])],
  },
  {
    sign_id: "COUNT_1_TO_5",
    category: "phrase",
    name_ar: "عد من 1 إلى 5",
    name_en: "Count 1 to 5",
    hand_requirement: "right_hand_sequence",
    can_execute: true,
    handshape_summary: "Sequential 1 -> 2 -> 3 -> 4 -> 5",
    keywords: ["عد", "احسب", "من واحد لخمسة", "count", "1 to 5", "one to five"],
    frames: [
      f([100, 0, 100, 100, 100], 600, 700),
      f([100, 0, 0, 100, 100], 600, 700),
      f([100, 0, 0, 0, 100], 600, 700),
      f([100, 0, 0, 0, 0], 600, 700),
      f([0, 0, 0, 0, 0], 600, 1200),
    ],
  },
];

// Right-hand alphabet candidates (English ASL & Arabic Sign Alphabet static flexion candidates)
const alphabetEntries = [
  {
    sign_id: "ASL_A",
    category: "letter_en",
    name_ar: "حرف A",
    name_en: "Letter A (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Fingers closed, thumb upright beside index [0,100,100,100,100]",
    keywords: ["a", "letter a", "حرف a"],
    frames: [f([0, 100, 100, 100, 100])],
  },
  {
    sign_id: "ASL_B",
    category: "letter_en",
    name_ar: "حرف B",
    name_en: "Letter B (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Four fingers open, thumb folded [100,0,0,0,0]",
    keywords: ["b", "letter b", "حرف b"],
    frames: [f([100, 0, 0, 0, 0])],
  },
  {
    sign_id: "ASL_C",
    category: "letter_en",
    name_ar: "حرف C",
    name_en: "Letter C (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Curved half-open C hand [50,50,50,50,50]",
    keywords: ["c", "letter c", "حرف c"],
    frames: [f([50, 50, 50, 50, 50])],
  },
  {
    sign_id: "ASL_D",
    category: "letter_en",
    name_ar: "حرف D",
    name_en: "Letter D (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index up, others pinched half/closed [50,0,100,100,100]",
    keywords: ["d", "letter d", "حرف d"],
    frames: [f([50, 0, 100, 100, 100])],
  },
  {
    sign_id: "ASL_E",
    category: "letter_en",
    name_ar: "حرف E",
    name_en: "Letter E (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Fingers half-curled, thumb tucked [100,50,50,50,50]",
    keywords: ["e", "letter e", "حرف e"],
    frames: [f([100, 50, 50, 50, 50])],
  },
  {
    sign_id: "ASL_F",
    category: "letter_en",
    name_ar: "حرف F",
    name_en: "Letter F (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb-index touch, others open [50,50,0,0,0]",
    keywords: ["f", "letter f", "حرف f"],
    frames: [f([50, 50, 0, 0, 0])],
  },
  {
    sign_id: "ASL_I",
    category: "letter_en",
    name_ar: "حرف I",
    name_en: "Letter I (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Pinky up only [100,100,100,100,0]",
    keywords: ["i", "letter i", "حرف i"],
    frames: [f([100, 100, 100, 100, 0])],
  },
  {
    sign_id: "ASL_L",
    category: "letter_en",
    name_ar: "حرف L",
    name_en: "Letter L (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & index open [0,0,100,100,100]",
    keywords: ["l", "letter l", "حرف l"],
    frames: [f([0, 0, 100, 100, 100])],
  },
  {
    sign_id: "ASL_S",
    category: "letter_en",
    name_ar: "حرف S",
    name_en: "Letter S (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Closed fist [100,100,100,100,100]",
    keywords: ["s", "letter s", "حرف s"],
    frames: [f([100, 100, 100, 100, 100])],
  },
  {
    sign_id: "ASL_V",
    category: "letter_en",
    name_ar: "حرف V",
    name_en: "Letter V (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index & middle open [100,0,0,100,100]",
    keywords: ["v", "letter v", "حرف v"],
    frames: [f([100, 0, 0, 100, 100])],
  },
  {
    sign_id: "ASL_W",
    category: "letter_en",
    name_ar: "حرف W",
    name_en: "Letter W (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index, middle & ring open [100,0,0,0,100]",
    keywords: ["w", "letter w", "حرف w"],
    frames: [f([100, 0, 0, 0, 100])],
  },
  {
    sign_id: "ASL_X",
    category: "letter_en",
    name_ar: "حرف X",
    name_en: "Letter X (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Hooked index [100,50,100,100,100]",
    keywords: ["x", "letter x", "حرف x"],
    frames: [f([100, 50, 100, 100, 100])],
  },
  {
    sign_id: "ASL_Y",
    category: "letter_en",
    name_ar: "حرف Y",
    name_en: "Letter Y (ASL)",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & pinky open [0,100,100,100,0]",
    keywords: ["y", "letter y", "حرف y"],
    frames: [f([0, 100, 100, 100, 0])],
  },
  // Arabic Sign Alphabet (static right-hand candidates)
  {
    sign_id: "ARSL_ALEF",
    category: "letter_ar",
    name_ar: "حرف أ / ا",
    name_en: "Arabic Letter Alef",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb upright beside closed fist [0,100,100,100,100]",
    keywords: ["ا", "أ", "الف", "ألف", "حرف ا", "حرف أ", "حرف الف"],
    frames: [f([0, 100, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_BAA",
    category: "letter_ar",
    name_ar: "حرف ب",
    name_en: "Arabic Letter Baa",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index extended, thumb closed [100,0,100,100,100]",
    keywords: ["ب", "باء", "حرف ب", "حرف باء"],
    frames: [f([100, 0, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_TAA",
    category: "letter_ar",
    name_ar: "حرف ت",
    name_en: "Arabic Letter Taa",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index & middle open [100,0,0,100,100]",
    keywords: ["ت", "تاء", "حرف ت", "حرف تاء"],
    frames: [f([100, 0, 0, 100, 100])],
  },
  {
    sign_id: "ARSL_THAA",
    category: "letter_ar",
    name_ar: "حرف ث",
    name_en: "Arabic Letter Thaa",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Index, middle & ring open [100,0,0,0,100]",
    keywords: ["ث", "ثاء", "حرف ث", "حرف ثاء"],
    frames: [f([100, 0, 0, 0, 100])],
  },
  {
    sign_id: "ARSL_DAL",
    category: "letter_ar",
    name_ar: "حرف د",
    name_en: "Arabic Letter Dal",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & index curved C-arc [50,50,100,100,100]",
    keywords: ["د", "دال", "حرف د", "حرف دال"],
    frames: [f([50, 50, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_SEEN",
    category: "letter_ar",
    name_ar: "حرف س",
    name_en: "Arabic Letter Seen",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Open five digits [0,0,0,0,0]",
    keywords: ["س", "سين", "حرف س", "حرف سين"],
    frames: [f([0, 0, 0, 0, 0])],
    limitation_note_ar: "في لغة الإشارة العربية تتقوس الأصابع أو تتباعد؛ تم تقريبها على المحركات الـ 5.",
  },
  {
    sign_id: "ARSL_SHEEN",
    category: "letter_ar",
    name_ar: "حرف ش",
    name_en: "Arabic Letter Sheen",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Half-curved five digits [50,50,50,50,50]",
    keywords: ["ش", "شين", "حرف ش", "حرف شين"],
    frames: [f([50, 50, 50, 50, 50])],
  },
  {
    sign_id: "ARSL_LAM",
    category: "letter_ar",
    name_ar: "حرف ل",
    name_en: "Arabic Letter Lam",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Thumb & index L-shape [0,0,100,100,100]",
    keywords: ["ل", "لام", "حرف ل", "حرف لام"],
    frames: [f([0, 0, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_MEEM",
    category: "letter_ar",
    name_ar: "حرف م",
    name_en: "Arabic Letter Meem",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Closed fist [100,100,100,100,100]",
    keywords: ["م", "ميم", "حرف م", "حرف ميم"],
    frames: [f([100, 100, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_NOON",
    category: "letter_ar",
    name_ar: "حرف ن",
    name_en: "Arabic Letter Noon",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Hooked index [100,50,100,100,100]",
    keywords: ["ن", "نون", "حرف ن", "حرف نون"],
    frames: [f([100, 50, 100, 100, 100])],
  },
  {
    sign_id: "ARSL_YAA",
    category: "letter_ar",
    name_ar: "حرف ي",
    name_en: "Arabic Letter Yaa",
    hand_requirement: "right_hand_static",
    can_execute: true,
    handshape_summary: "Pinky extended [100,100,100,100,0]",
    keywords: ["ي", "ياء", "حرف ي", "حرف ياء"],
    frames: [f([100, 100, 100, 100, 0])],
  },
];

const unsupportedEntries = [
  {
    sign_id: "TWO_HAND_CLAP",
    category: "unsupported_motion",
    name_ar: "تصفيق / صقف",
    name_en: "Clap / Applause",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Requires both palms clapping together",
    keywords: ["تصفيق", "صقف", "سقف", "زقف", "clap", "applause"],
    frames: [],
    alternative_sign_id: "ROCK_HORNS",
    limitation_note_ar: "يتطلب ذراعين/يدين معاً للتصفيق. البديل المقترح للتشجيع بيد يمنى واحدة: ROCK_HORNS.",
    limitation_note_en: "Requires two hands clapping. Single-hand encouragement substitute: ROCK_HORNS.",
  },
  {
    sign_id: "TWO_HAND_HUG",
    category: "unsupported_motion",
    name_ar: "عناق / حضن",
    name_en: "Hug / Embrace",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Requires both arms crossing chest",
    keywords: ["عناق", "حضن", "احضن", "hug", "embrace"],
    frames: [],
    alternative_sign_id: "ILY_SHAPE",
    limitation_note_ar: "يتطلب ذراعين معاً. أقرب تعبير مودة بيد واحدة: ILY_SHAPE.",
    limitation_note_en: "Requires two arms crossing. Single-hand affection substitute: ILY_SHAPE.",
  },
  {
    sign_id: "TWO_HAND_BOOK",
    category: "unsupported_motion",
    name_ar: "كتاب / قراءة",
    name_en: "Book / Read",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Requires both palms opening like book pages",
    keywords: ["كتاب", "اقرا", "اقرأ", "قراءة", "قرايه", "book", "read"],
    frames: [],
    alternative_sign_id: "OPEN_HAND",
    limitation_note_ar: "إشارة الكتاب في لغة الإشارة تتطلب كفين مفتوحين معاً (يدين).",
    limitation_note_en: "Book/read requires two flat palms opening together.",
  },
  {
    sign_id: "TWO_HAND_HELP",
    category: "unsupported_motion",
    name_ar: "مساعدة / ساعدني",
    name_en: "Help / Assist",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Fist resting on opposite open palm lifting upward",
    keywords: ["مساعدة", "مساعده", "ساعدني", "اساعدك", "help", "assist"],
    frames: [],
    alternative_sign_id: "THUMB_UP",
    limitation_note_ar: "إشارة المساعدة تتطلب يداً مغلقة فوق راحة اليد الأخرى (ذراعين).",
    limitation_note_en: "Sign for help uses one fist supported by the opposite palm (two hands).",
  },
  {
    sign_id: "TWO_HAND_HOUSE",
    category: "unsupported_motion",
    name_ar: "بيت / منزل",
    name_en: "House / Home",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Two hands forming roof triangle + walls",
    keywords: ["بيت", "منزل", "دار", "house", "home"],
    frames: [],
    alternative_sign_id: null,
    limitation_note_ar: "إشارة البيت تتطلب التقاء اليدين لتشكيل سقف المنزل.",
    limitation_note_en: "House sign requires two hands forming a pitched roof.",
  },
  {
    sign_id: "TWO_HAND_TOGETHER",
    category: "unsupported_motion",
    name_ar: "مع بعض / سوا / عائلة / عمل",
    name_en: "Together / Work / Family",
    hand_requirement: "two_hands_required",
    can_execute: false,
    handshape_summary: "Symmetric two-hand interaction",
    keywords: ["سوا", "مع بعض", "عائلة", "عيلة", "اسرة", "شغل", "عمل", "يدين", "ايدين", "ذراعين", "دراعين", "الاتنين", "together", "family", "work", "two hands", "both hands", "two arms"],
    frames: [],
    alternative_sign_id: null,
    limitation_note_ar: "هذه الإشارات تتطلب ذراعين/يدين متقابلتين ولا يمكن تمثيلها بيد يمنى واحدة فقط.",
    limitation_note_en: "Requires two interacting hands/arms; cannot be signed with one hand.",
  },
  {
    sign_id: "WRIST_THANKS",
    category: "unsupported_motion",
    name_ar: "شكراً",
    name_en: "Thank you",
    hand_requirement: "wrist_or_arm_required",
    can_execute: false,
    handshape_summary: "Hand moves outward from chin/chest",
    keywords: ["شكرا", "شكراً", "متشكر", "متشكرين", "مشكور", "thanks", "thank you"],
    frames: [],
    alternative_sign_id: "OPEN_HAND",
    limitation_note_ar: "إشارة الشكر تحتاج حركة الذراع من الذقن للأمام، غير متاحة بدون ذراع متحرك.",
    limitation_note_en: "Requires arm motion outward from chin; static fingers alone are insufficient.",
  },
  {
    sign_id: "WRIST_YES_NO",
    category: "unsupported_motion",
    name_ar: "نعم / لا",
    name_en: "Yes / No",
    hand_requirement: "wrist_or_arm_required",
    can_execute: false,
    handshape_summary: "Yes needs wrist nod; No needs head/wrist turn",
    keywords: ["نعم", "ايوه", "أيوه", "اه", "أجل", "لا", "لأ", "كلا", "yes", "yeah", "yep", "no", "nope"],
    frames: [],
    alternative_sign_id: null,
    limitation_note_ar: "نعم ولا يعتمدان على حركة الرسغ أو الرأس ولا تكفي حركة الأصابع.",
    limitation_note_en: "Yes/No require wrist nod or head shake.",
  },
  {
    sign_id: "ARM_DAILY_ACTIONS",
    category: "unsupported_motion",
    name_ar: "وداع / أكل / شرب / نوم / مشاعر",
    name_en: "Goodbye / Eat / Drink / Sleep / Emotions",
    hand_requirement: "wrist_or_arm_required",
    can_execute: false,
    handshape_summary: "Needs wrist wave, mouth/cheek contact, or facial expression",
    keywords: [
      "باي", "مع السلامة", "وداعا", "اكل", "اكلت", "طعام", "شرب", "اشرب", "ميه", "ماء",
      "نوم", "نام", "انام", "تعبان", "مريض", "زعلان", "حزين", "فرحان", "سعيد",
      "اسف", "آسف", "معلش", "goodbye", "bye", "eat", "food", "drink", "water",
      "sleep", "tired", "sick", "sad", "happy", "sorry",
    ],
    frames: [],
    alternative_sign_id: null,
    limitation_note_ar: "تعتمد على ملامسة الوجه/الفم أو حركة الذراع وتعابير الوجه غير الموجودة باليد.",
    limitation_note_en: "Requires face/body contact, arm movement, or facial expression.",
  },
];

// Validate all executable frames before uploading to Supabase
const buckets = {
  core: coreEntries,
  numbers: numberEntries,
  alphabet: alphabetEntries,
  phrases: phraseEntries,
  unsupported: unsupportedEntries,
};

const allowedLevels = new Set([0, 50, 100]);
const seenIds = new Set();
let totalSigns = 0;
let executableSigns = 0;
let unsupportedSigns = 0;

for (const [bucketName, items] of Object.entries(buckets)) {
  for (const item of items) {
    if (seenIds.has(item.sign_id)) {
      throw new Error(`Duplicate sign_id ${item.sign_id} in bucket ${bucketName}`);
    }
    seenIds.add(item.sign_id);
    totalSigns++;
    if (item.can_execute) {
      executableSigns++;
      if (!Array.isArray(item.frames) || item.frames.length === 0 || item.frames.length > 12) {
        throw new Error(`Invalid frames count for ${item.sign_id}`);
      }
      let totalMs = 0;
      for (const frame of item.frames) {
        if (!Array.isArray(frame.p) || frame.p.length !== 5 || !frame.p.every((v) => allowedLevels.has(v))) {
          throw new Error(`Invalid discrete pose for ${item.sign_id}: ${JSON.stringify(frame.p)}`);
        }
        if (frame.move_ms < 500 || frame.move_ms > 5000 || frame.hold_ms < 0 || frame.hold_ms > 5000) {
          throw new Error(`Invalid frame timing for ${item.sign_id}`);
        }
        totalMs += frame.move_ms + frame.hold_ms;
      }
      if (totalMs > 20000) {
        throw new Error(`Sequence duration > 20s for ${item.sign_id}`);
      }
    } else {
      unsupportedSigns++;
    }
  }
}

async function kvSet(key, value) {
  const res = await fetch(SUPABASE_KV_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-store-secret": SUPABASE_KV_SECRET,
    },
    body: JSON.stringify({ op: "set", key, value }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Failed setting ${key}: HTTP ${res.status}`);
  }
}

await kvSet("hand:catalog:bucket:core_v1", buckets.core);
await kvSet("hand:catalog:bucket:numbers_v1", buckets.numbers);
await kvSet("hand:catalog:bucket:alphabet_v1", buckets.alphabet);
await kvSet("hand:catalog:bucket:phrases_v1", buckets.phrases);
await kvSet("hand:catalog:bucket:unsupported_v1", buckets.unsupported);
await kvSet("hand:catalog:meta_v1", {
  version: 1,
  updated_at: new Date().toISOString(),
  total_signs: totalSigns,
  executable_signs: executableSigns,
  unsupported_signs: unsupportedSigns,
});

console.log(
  `Seeded Supabase right-hand catalog successfully: ${totalSigns} total (${executableSigns} executable, ${unsupportedSigns} hardware-blocked).`
);
