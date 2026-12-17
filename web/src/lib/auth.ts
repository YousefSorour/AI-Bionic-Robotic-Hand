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

// A deployed site is reachable by anyone with the link, so control fails closed:
// in production every control/status endpoint refuses to run until a passcode is
// configured. Only `next dev` (NODE_ENV=development) may run without one.
export const MIN_PASSCODE_LENGTH = 8;

function configuredPasscode(): string {
  return (process.env.CONTROL_PASSCODE ?? "").trim();
}

function openAccessAllowed(): boolean {
  return process.env.REQUIRE_CONTROL_PASSCODE !== "true";
}

export function isPasscodeRequired(): boolean {
  return configuredPasscode().length > 0 || !openAccessAllowed();
}

export function requireControlPasscode(req: Request): NextResponse | null {
  const expected = configuredPasscode();
  if (!expected) {
    if (openAccessAllowed()) return null;
    return NextResponse.json(
      {
        error: "passcode_not_configured",
        message: "Set CONTROL_PASSCODE (at least 8 characters) in the deployment's environment variables.",
      },
      { status: 503 }
    );
  }
  if (expected.length < MIN_PASSCODE_LENGTH) {
    return NextResponse.json(
      { error: "passcode_too_short", message: `CONTROL_PASSCODE must be at least ${MIN_PASSCODE_LENGTH} characters.` },
      { status: 503 }
    );
  }
  const provided = req.headers.get("x-control-passcode") ?? "";
  if (!safeEqual(provided, expected)) {
    return NextResponse.json({ error: "invalid or missing passcode" }, { status: 401 });
  }
  return null;
}
