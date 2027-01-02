import { NextResponse } from "next/server";
import { readSessionToken } from "@/lib/auth";
import { getRegistrationsByStudent, getUserBySessionToken } from "@/lib/db";
import { buildTaskPassToken } from "@/lib/pass-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = readSessionToken(request);
  const user = await getUserBySessionToken(token);
  if (!user) {
    return NextResponse.json({ registrations: [] }, { status: 200 });
  }

  const registrations = (await getRegistrationsByStudent(user.email, user.studentId)).map((reg) => ({
    ...reg,
    passToken: buildTaskPassToken({
      registrationId: reg.registrationId,
      memberId: user.memberId,
      trackId: reg.trackId,
      trackTitle: reg.trackTitle,
      participationType: reg.participationType,
      teamSize: reg.teamSize,
      teamName: reg.teamName,
      teamMembers: reg.teamMembers,
      fullName: reg.fullName || user.fullName,
      email: reg.email || user.email,
      mobileNumber: reg.mobileNumber || user.mobileNumber,
      department: reg.department || user.department,
      yearOfStudy: reg.yearOfStudy || user.yearOfStudy,
      studentId: reg.studentId || user.studentId,
      collegeName: reg.collegeName || user.collegeName,
    }),
  }));

  return NextResponse.json(
    { registrations },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
