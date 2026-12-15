import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

export function requireDeviceToken(req: Request): NextResponse | null {
  const expected = (process.env.DEVICE_TOKEN ?? "").trim();
  if (!expected) {
    return NextResponse.json({ error: "DEVICE_TOKEN is not configured on server" }, { status: 503 });
  }
  const provided = req.headers.get("x-device-token") ?? "";
  if (!safeEqual(provided, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}

export function isPasscodeRequired(): boolean {
  return (process.env.CONTROL_PASSCODE ?? "").trim().length > 0;
}

export function requireControlPasscode(req: Request): NextResponse | null {
  const expected = (process.env.CONTROL_PASSCODE ?? "").trim();
  if (!expected) return null;
  const provided = req.headers.get("x-control-passcode") ?? "";
  if (!safeEqual(provided, expected)) {
    return NextResponse.json({ error: "invalid or missing passcode" }, { status: 401 });
  }
  return null;
}
