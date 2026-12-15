import { NextResponse } from "next/server";
import { requireControlPasscode } from "@/lib/auth";
import { appendEvent, requestStop } from "@/lib/store";

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  await requestStop();
  await appendEvent("stop", "Emergency stop requested from Vercel UI");
  return NextResponse.json({ stopped: true });
}
