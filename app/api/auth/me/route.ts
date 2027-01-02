import { NextResponse } from "next/server";
import { readSessionToken } from "@/lib/auth";
import { getUserBySessionToken } from "@/lib/db";
import { buildMemberPassToken } from "@/lib/pass-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const token = readSessionToken(request);
    const user = await getUserBySessionToken(token);
    const withPass = user ? { ...user, passToken: buildMemberPassToken(user) } : null;
    return NextResponse.json({ user: withPass }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Session lookup failed:", err);
    return NextResponse.json({ user: null }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
