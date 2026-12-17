export interface FingerSpec {
  index: number;
  key: "thumb" | "index" | "middle" | "ring" | "little";
  name: string;
  nameAr: string;
  channel: string;
}

export const FINGER_SPECS: readonly FingerSpec[] = [
  { index: 0, key: "thumb", name: "Thumb", nameAr: "الإبهام", channel: "CH0" },
  { index: 1, key: "index", name: "Index", nameAr: "السبابة", channel: "CH4" },
  { index: 2, key: "middle", name: "Middle", nameAr: "الوسطى", channel: "CH3" },
  { index: 3, key: "ring", name: "Ring", nameAr: "البنصر", channel: "CH2" },
  { index: 4, key: "little", name: "Little", nameAr: "الخنصر", channel: "CH1" },
] as const;

export function flexionToDegrees(percent: number): number {
  const clamped = Math.max(0, Math.min(100, percent));
  return Math.round(90 - (clamped / 100) * 90);
}
