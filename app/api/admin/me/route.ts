import { NextResponse } from "next/server";
import { readAdminSessionToken } from "@/lib/adminAuth";
import { getAdminBySessionToken } from "@/lib/db";
import { buildCoordPassToken } from "@/lib/pass-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const token = readAdminSessionToken(request);
    const admin = await getAdminBySessionToken(token);
    const withPass = admin ? { ...admin, passToken: buildCoordPassToken(admin) } : null;
    return NextResponse.json(
      { admin: withPass },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("Admin session check error:", err);
    return NextResponse.json(
      { admin: null },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }
}
