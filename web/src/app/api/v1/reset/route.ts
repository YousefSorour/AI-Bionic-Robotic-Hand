import { NextResponse } from "next/server";
import { requireControlPasscode } from "@/lib/auth";
import { appendEvent, requestReset } from "@/lib/store";

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  await requestReset();
  await appendEvent("reset", "Reset requested from Vercel UI");
  return NextResponse.json({ reset: true });
}
