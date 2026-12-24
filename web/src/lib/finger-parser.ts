const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const NON_WORD = /[^\p{L}\p{N}_]+/gu;

const CHAR_MAP: Record<string, string> = {
  أ: "ا",
  إ: "ا",
  آ: "ا",
  ٱ: "ا",
  ى: "ي",
  ة: "ه",
  ؤ: "و",
  ئ: "ي",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

const NEGATORS = new Set([
  "مش", "مو", "مب", "ما", "ليس", "لست", "ليست", "مفيش", "مافيش", "بلاش", "لم", "لن", "ولا",
  "not", "never", "don", "dont", "doesn", "didn", "isn", "aren", "wasn", "won", "cannot",
]);
const QUESTION_WORDS = new Set(["هل"]);

export const FINGER_NAMES_AR = ["الإبهام", "السبابة", "الوسطى", "البنصر", "الخنصر"] as const;

const FINGER_ACTION_OPEN = new Set([
  "افتح", "تفتح", "يفتح", "نفتح", "فتح", "فك", "تفك", "يفك",
  "مفتوح", "مفتوحه", "مفتوحين", "مفتوحات",
  "افرد", "تفرد", "يفرد", "نفرد", "فرد", "مفرود", "مفروده", "مفرودين",
  "ابسط", "تبسط", "يبسط", "بسط", "مبسوط", "مبسوطه", "مبسوطين",
  "ارفع", "ترفع", "يرفع", "نرفع", "رفع", "مرفوع", "مرفوعه", "مرفوعين",
  "مد", "تمد", "يمد", "ممدود", "ممدوده", "فوق", "طالع", "طلوع",
  "open", "opened", "extend", "extended", "unfold", "unfolded",
  "straighten", "straight", "raise", "raised", "up", "release",
]);

const FINGER_ACTION_HALF = new Set([
  "نصف", "نص", "مقوس", "مقوسه", "مقوسين", "مخلب",
  "half", "halfway", "semi", "partially", "partial", "mid",
]);

const FINGER_ACTION_CLOSE = new Set([
  "اقفل", "تقفل", "يقفل", "نقفل", "قفل",
  "مقفول", "مقفوله", "مقفولين", "مقفولات",
  "اغلق", "تغلق", "يغلق", "مغلق", "مغلقه", "مغلقين",
  "اتني", "تتني", "يتني", "اثني", "تثني", "يثني", "ثني", "متني", "متنيه", "متنيين", "مثني", "مثنيه",
  "اطوي", "تطوي", "يطوي", "مطوي", "مطويه",
  "ضم", "اضم", "تضم", "يضم", "مضموم", "مضمومه", "مضمومين",
  "نزل", "تنزل", "ينزل", "ننزل", "منزل", "تحت",
  "اقبض", "تقبض", "يقبض", "مقبوض", "مقبوضه",
  "close", "closed", "shut", "fold", "folded", "bend", "bent",
  "curl", "curled", "flex", "flexed", "down", "clench", "clenched",
]);

const FINGER_TARGET_MAP: Record<string, number> = {
  الاول: 0, اول: 0, اولاني: 0, الاولاني: 0, ابهام: 0, الابهام: 0,
  thumb: 0, first: 0, "1st": 0, "1": 0,
  التاني: 1, الثاني: 1, تاني: 1, ثاني: 1, سبابه: 1, السبابه: 1,
  index: 1, pointer: 1, second: 1, "2nd": 1, "2": 1,
  التالت: 2, الثالث: 2, تالت: 2, ثالث: 2, وسطي: 2, الوسطي: 2, اوسط: 2, الاوسط: 2,
  middle: 2, third: 2, "3rd": 2, "3": 2,
  الرابع: 3, رابع: 3, بنصر: 3, البنصر: 3,
  ring: 3, fourth: 3, "4th": 3, "4": 3,
  الخامس: 4, خامس: 4, اخير: 4, الاخير: 4, خنصر: 4, الخنصر: 4,
  pinky: 4, little: 4, fifth: 4, "5th": 4, "5": 4,
};

const FINGER_NOUNS = new Set(["صباع", "الصباع", "اصبع", "الاصبع", "صابع", "الصابع", "finger", "fingers", "digit", "digits"]);
const FINGER_GROUP_PLURAL = new Set(["صوابع", "الصوابع", "اصابع", "الاصابع", "الايد", "اليد", "hand"]);
const ALL_FINGERS_WORDS = new Set(["كل", "الكل", "كله", "كلهم", "جميع", "all", "every", "everything"]);
const REST_FINGERS_WORDS = new Set(["باقي", "الباقي", "باقيين", "الباقيين", "بقيه", "البقيه", "التانيين", "الاخرين", "others", "other", "rest", "remaining"]);
const EXCEPT_WORDS = new Set(["ماعدا", "عدا", "الا", "غير", "باستثناء", "except", "without", "excluding"]);
const NEGATED_AR_PREFIX_RE = /^(?:ما?|مت|مي|من)(?:ت|ي|ن)?(?:فتح|قفل|غلق|تني|ثني|فرد|بسط|رفع|نزل|ضم|طوي)ش$/;

function normalizeFingerInput(raw: string): string {
  let s = raw.normalize("NFKC").replace(DIACRITICS, "").replaceAll("ـ", "");
  s = [...s].map((ch) => CHAR_MAP[ch] ?? ch).join("").toLowerCase();
  s = s.replace(NON_WORD, " ").replaceAll("_", " ");
  return s.trim().split(/\s+/).filter(Boolean).join(" ");
}

function actionForToken(tok: string): number | null {
  if (FINGER_ACTION_OPEN.has(tok)) return 0;
  if (FINGER_ACTION_HALF.has(tok)) return 50;
  if (FINGER_ACTION_CLOSE.has(tok)) return 100;
  return null;
}

function expandCustomFingerTokens(normalized: string): string[] {
  const rawTokens = normalized.split(" ").filter(Boolean);
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (tok === "و" || tok === "and" || tok === "then" || tok === "ثم") continue;
    if (tok.startsWith("و") && tok.length > 2) {
      const rest = tok.slice(1);
      if (
        actionForToken(rest) !== null ||
        FINGER_TARGET_MAP[rest] !== undefined ||
        FINGER_NOUNS.has(rest) ||
        FINGER_GROUP_PLURAL.has(rest) ||
        ALL_FINGERS_WORDS.has(rest) ||
        REST_FINGERS_WORDS.has(rest) ||
        EXCEPT_WORDS.has(rest)
      ) {
        out.push(rest);
        continue;
      }
    }
    out.push(tok);
  }
  return out;
}

/** Formats a 5-finger pose into an Arabic state summary. */
export function formatPoseSummaryAr(pose: number[]): string {
  return FINGER_NAMES_AR.map((name, idx) => {
    const v = pose[idx] ?? 0;
    const stateAr = v === 0 ? "مفتوح" : v === 100 ? "مقفول" : `${v}%`;
    return `${name}: ${stateAr}`;
  }).join(" · ");
}

/**
 * Parses natural Arabic/English individual-finger actuation instructions such as
 * "عايزك تفتح الصباع الأول وتقفل الثاني والثالث، وتفتح الرابع والخامس" or
 * "open thumb and pinky, close index and middle".
 */
export function parseCustomFingerPose(
  rawText: string,
  normalizedInput?: string
): { pose: number[]; caution: string | null; summaryAr: string; summaryEn: string } | null {
  const normalized = normalizedInput ?? normalizeFingerInput(rawText);
  if (!normalized) return null;

  const tokens = expandCustomFingerTokens(normalized);
  if (tokens.length < 2) return null;

  const hasFingerOrGroup = tokens.some(
    (t) =>
      FINGER_TARGET_MAP[t] !== undefined ||
      FINGER_NOUNS.has(t) ||
      FINGER_GROUP_PLURAL.has(t) ||
      ALL_FINGERS_WORDS.has(t) ||
      REST_FINGERS_WORDS.has(t)
  );
  const hasAction = tokens.some((t) => actionForToken(t) !== null || NEGATED_AR_PREFIX_RE.test(t));
  if (!hasFingerOrGroup || !hasAction) return null;

  if (
    tokens.some((t) => NEGATORS.has(t) || NEGATED_AR_PREFIX_RE.test(t) || QUESTION_WORDS.has(t)) ||
    rawText.includes("?") ||
    rawText.includes("؟")
  ) {
    const isQuestion = rawText.includes("?") || rawText.includes("؟") || tokens.some((t) => QUESTION_WORDS.has(t));
    return {
      pose: [0, 0, 0, 0, 0],
      caution: isQuestion ? "question" : "negation",
      summaryAr: "",
      summaryEn: "",
    };
  }

  const pose = [0, 0, 0, 0, 0];
  const touched = [false, false, false, false, false];
  let currentAction: number | null = null;
  let pendingTargets: number[] = [];
  let pendingAll = false;
  let pendingRest = false;
  let lastTargets: number[] = [];
  let hasExceptPending = false;
  let appliedCount = 0;

  const applyToTarget = (idx: number, val: number) => {
    pose[idx] = val;
    touched[idx] = true;
    appliedCount++;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const nextTok = tokens[i + 1];

    if (EXCEPT_WORDS.has(tok)) {
      hasExceptPending = true;
      continue;
    }

    const act = actionForToken(tok);
    if (act !== null) {
      if (pendingTargets.length > 0 || pendingAll || pendingRest) {
        if (pendingAll) {
          for (let a = 0; a < 5; a++) applyToTarget(a, act);
        }
        if (pendingRest) {
          for (let a = 0; a < 5; a++) {
            if (!touched[a]) applyToTarget(a, act);
          }
        }
        for (const idx of pendingTargets) applyToTarget(idx, act);
        lastTargets = [...pendingTargets];
        pendingTargets = [];
        pendingAll = false;
        pendingRest = false;
        currentAction = null;
      } else if (lastTargets.length > 0 && (act === 50 || currentAction !== null)) {
        const prevWord = tokens[i - 1];
        if (
          prevWord &&
          FINGER_TARGET_MAP[prevWord] !== undefined &&
          /^(مفتوح|مقفول|مغلق|متني|مثني|مطوي|مضموم|مرفوع|منزل|مقوس|نصف|نص|open|opened|closed|half|halfway|bent|folded|curled)/.test(
            tok
          )
        ) {
          const targetIdx = FINGER_TARGET_MAP[prevWord];
          applyToTarget(targetIdx, act);
          lastTargets = [targetIdx];
          currentAction = act;
        } else {
          currentAction = act;
        }
      } else {
        currentAction = act;
      }
      hasExceptPending = false;
      continue;
    }

    if (ALL_FINGERS_WORDS.has(tok) || (FINGER_GROUP_PLURAL.has(tok) && FINGER_TARGET_MAP[nextTok ?? ""] === undefined)) {
      if (currentAction !== null) {
        for (let a = 0; a < 5; a++) applyToTarget(a, currentAction);
        lastTargets = [0, 1, 2, 3, 4];
      } else {
        pendingAll = true;
      }
      continue;
    }

    if (REST_FINGERS_WORDS.has(tok)) {
      if (currentAction !== null) {
        const applied: number[] = [];
        for (let a = 0; a < 5; a++) {
          if (!touched[a]) {
            applyToTarget(a, currentAction);
            applied.push(a);
          }
        }
        lastTargets = applied;
      } else {
        pendingRest = true;
      }
      continue;
    }

    const fingerIdx = FINGER_TARGET_MAP[tok];
    if (fingerIdx !== undefined) {
      if (hasExceptPending && currentAction !== null) {
        const inverted = currentAction === 100 ? 0 : 100;
        applyToTarget(fingerIdx, inverted);
        lastTargets = [fingerIdx];
        continue;
      }
      if (currentAction !== null) {
        applyToTarget(fingerIdx, currentAction);
        lastTargets = [fingerIdx];
      } else {
        pendingTargets.push(fingerIdx);
      }
      continue;
    }

    if (/^\d{1,3}$/.test(tok)) {
      const pct = Math.max(0, Math.min(100, Number(tok)));
      if (
        lastTargets.length > 0 &&
        (rawText.includes("%") || tokens[i + 1] === "في" || tokens[i + 1] === "بالميه" || tokens[i + 1] === "percent")
      ) {
        for (const idx of lastTargets) applyToTarget(idx, pct);
      }
    }
  }

  if (appliedCount === 0) return null;

  return {
    pose,
    caution: null,
    summaryAr: formatPoseSummaryAr(pose),
    summaryEn: `Custom Finger Pose [${pose.join(", ")}]%`,
  };
}
