import { NextResponse } from "next/server";
import { attachSessionCookie, readSessionToken, SIGNUP_YEAR_OPTIONS } from "@/lib/auth";
import {
  createSession,
  DuplicateUserError,
  getUserBySessionToken,
  updateUserProfile,
} from "@/lib/db";
import { buildMemberPassToken } from "@/lib/pass-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_CHARS_RE = /^[+\d()\s-]+$/;

export async function PUT(request: Request) {
  const token = readSessionToken(request);
  const user = await getUserBySessionToken(token);
  if (!user) {
    return NextResponse.json({ error: "Please log in to edit your profile." }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      fullName?: string;
      email?: string;
      department?: string;
      yearOfStudy?: string;
      studentId?: string;
      mobileNumber?: string;
      collegeName?: string;
      currentPassword?: string;
      newPassword?: string;
    };

    const fullName = String(body.fullName ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const department = String(body.department ?? "").trim();
    const yearOfStudy = String(body.yearOfStudy ?? "").trim();
    const studentId = String(body.studentId ?? "").trim();
    const mobileNumber = String(body.mobileNumber ?? "").trim();
    const collegeName = String(body.collegeName ?? "").trim();

    if (fullName.length < 2) {
      return NextResponse.json({ error: "Full name must be at least 2 characters." }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (department.length < 2) {
      return NextResponse.json({ error: "Department is required." }, { status: 400 });
    }
    if (!(SIGNUP_YEAR_OPTIONS as readonly string[]).includes(yearOfStudy)) {
      return NextResponse.json({ error: "Please select a valid year of study." }, { status: 400 });
    }
    if (studentId.length < 2) {
      return NextResponse.json({ error: "Roll number is required." }, { status: 400 });
    }
    const digits = mobileNumber.replace(/\D/g, "");
    if (!PHONE_CHARS_RE.test(mobileNumber) || digits.length < 10 || digits.length > 15) {
      return NextResponse.json(
        { error: "Please enter a valid contact number (10 to 15 digits)." },
        { status: 400 },
      );
    }

    const updated = await updateUserProfile(
      user.userId,
      {
        fullName,
        email,
        department,
        yearOfStudy,
        studentId,
        mobileNumber,
        collegeName,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      },
      user,
    );

    const response = NextResponse.json(
      { user: { ...updated, passToken: buildMemberPassToken(updated) } },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
    // Re-issue signed session cookie with updated profile fields so all serverless
    // containers immediately reflect the latest profile without stale token claims.
    const refreshed = await createSession(updated.userId, updated);
    attachSessionCookie(request, response, refreshed.token, refreshed.expiresAt);
    return response;
  } catch (err) {
    if (err instanceof DuplicateUserError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Unable to update profile.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
