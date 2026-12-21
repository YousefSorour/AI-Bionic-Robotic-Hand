import { NextResponse } from "next/server";
import { translateSentenceForRightHand } from "@/lib/ai-agent";
import { requireControlPasscode } from "@/lib/auth";

export async function POST(req: Request) {
  const authErr = requireControlPasscode(req);
  if (authErr) return authErr;

  let body: { text?: string };
  try {
    body = (await req.json()) as { text?: string };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const text = (body.text ?? "").trim();
  if (!text || text.length > 500) {
    return NextResponse.json({ error: "text must be 1..500 characters" }, { status: 422 });
  }

  const analysis = await translateSentenceForRightHand(text);
  return NextResponse.json({ translation: analysis });
}
