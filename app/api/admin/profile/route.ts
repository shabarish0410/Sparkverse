import { NextResponse } from "next/server";
import { attachAdminSessionCookie, requireAdmin } from "@/lib/adminAuth";
import { createAdminSession, updateAdminProfile } from "@/lib/db";
import { buildCoordPassToken } from "@/lib/pass-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function PUT(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await request.json()) as {
      name?: string;
      role?: string;
      email?: string;
    };

    const name = String(body.name ?? "").trim();
    const role = String(body.role ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();

    if (name.length < 2) {
      return NextResponse.json({ error: "Coordinator name must be at least 2 characters." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    const updated = await updateAdminProfile(
      auth.admin.adminId,
      { name, role: role || auth.admin.role, email },
      auth.admin,
    );

    const response = NextResponse.json(
      { admin: { ...updated, passToken: buildCoordPassToken(updated) } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    const refreshed = await createAdminSession(updated.adminId, updated);
    attachAdminSessionCookie(response, refreshed.token, refreshed.expiresAt, request);
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to update coordinator profile.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
