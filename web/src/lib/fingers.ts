export interface FingerSpec {
  index: number;
  key: "thumb" | "index" | "middle" | "ring" | "little";
  name: string;
  nameAr: string;
  channel: string;
  openAngle: number;
  closedAngle: number;
}

export const FINGER_SPECS: readonly FingerSpec[] = [
  { index: 0, key: "thumb", name: "Thumb", nameAr: "الإبهام", channel: "CH0", openAngle: 180, closedAngle: 50 },
  { index: 1, key: "index", name: "Index", nameAr: "السبابة", channel: "CH4", openAngle: 180, closedAngle: 40 },
  { index: 2, key: "middle", name: "Middle", nameAr: "الوسطى", channel: "CH3", openAngle: 180, closedAngle: 55 },
  { index: 3, key: "ring", name: "Ring", nameAr: "البنصر", channel: "CH2", openAngle: 170, closedAngle: 30 },
  { index: 4, key: "little", name: "Little", nameAr: "الخنصر", channel: "CH1", openAngle: 180, closedAngle: 70 },
] as const;

export function flexionToDegrees(percent: number, fingerIndex = 0): number {
  const clamped = Math.max(0, Math.min(100, percent));
  const spec = FINGER_SPECS[fingerIndex] ?? FINGER_SPECS[0];
  return Math.round(spec.openAngle + ((spec.closedAngle - spec.openAngle) * clamped) / 100);
}
