import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { changeAdminPassword } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePasswordChange(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await request.json()) as {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    };

    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    const confirmPassword = body.confirmPassword !== undefined ? String(body.confirmPassword) : newPassword;

    if (!currentPassword) {
      return NextResponse.json({ error: "Please enter your current password." }, { status: 400 });
    }
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: "New password must be at least 6 characters." },
        { status: 400 },
      );
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: "New password and confirmation do not match." },
        { status: 400 },
      );
    }

    const updated = await changeAdminPassword(auth.admin.adminId, currentPassword, newPassword);
    return NextResponse.json(
      { ok: true, admin: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to update password.";
    const status = message.toLowerCase().includes("incorrect") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  return handlePasswordChange(request);
}

export async function PUT(request: Request) {
  return handlePasswordChange(request);
}
