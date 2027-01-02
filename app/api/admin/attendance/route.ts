import { NextResponse } from "next/server";
import { tracks } from "@/data/tracks";
import { requireAdmin } from "@/lib/adminAuth";
import {
  listAllRegistrations,
  listAttendanceRoster,
  lookupParticipantForAttendance,
  markParticipantAttendance,
  unmarkParticipantAttendance,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function trackTitleFor(trackId: string): string {
  return tracks.find((t) => t.id === trackId)?.title || trackId;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const assigned = auth.admin.assignedTrackId || "all";
  const isChief = assigned === "all";
  const url = new URL(request.url);
  const code = url.searchParams.get("code");

  if (code !== null) {
    const result = await lookupParticipantForAttendance(code);

    // Enforce track-coordinator scoping on Event QRs
    if (result.found && !isChief) {
      const targetTrackId =
        result.eventTrackId ||
        (result.isEventQr ? result.registrations[0]?.trackId || "" : "");

      if (result.isEventQr && targetTrackId && targetTrackId !== assigned) {
        return NextResponse.json(
          {
            error: `This Event QR belongs to "${trackTitleFor(targetTrackId)}". Your account is assigned to "${trackTitleFor(assigned)}" only.`,
            wrongTrack: true,
            requiredTrackId: targetTrackId,
            requiredTrackTitle: trackTitleFor(targetTrackId),
            result: null,
          },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }

      // Limit visible registrations to this coordinator's assigned track
      const scopedRegs = result.registrations.filter((r) => r.trackId === assigned);
      if (result.isEventQr && scopedRegs.length === 0) {
        return NextResponse.json(
          {
            error: `This participant is not registered for "${trackTitleFor(assigned)}".`,
            wrongTrack: true,
            result: null,
          },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }

      return NextResponse.json(
        { result: { ...result, registrations: scopedRegs } },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { result },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const [roster, registrations] = await Promise.all([
    listAttendanceRoster(assigned),
    listAllRegistrations(assigned),
  ]);
  const totalRegistrations = registrations.length;
  const totalParticipants = registrations.reduce(
    (sum, r) => sum + (r.participationType === "team" ? Math.max(2, r.teamSize || 2) : 1),
    0,
  );
  const checkedInCount = roster.filter((r) => Boolean(r.checkedInAt)).length;

  return NextResponse.json(
    {
      roster,
      assignedTrackId: assigned,
      stats: {
        totalRegistrations,
        totalParticipants,
        checkedInCount,
        pendingCount: Math.max(0, roster.length - checkedInCount),
      },
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const assigned = auth.admin.assignedTrackId || "all";
  const isChief = assigned === "all";

  try {
    const body = (await request.json()) as {
      participantKey?: string;
      memberId?: string;
      registrationId?: string;
      fullName?: string;
      trackId?: string;
    };

    const participantKey = String(body.participantKey ?? "").trim();
    const fullName = String(body.fullName ?? "").trim();
    const trackId = String(body.trackId ?? "general").trim();

    if (!participantKey || !fullName) {
      return NextResponse.json(
        { error: "Participant key and full name are required." },
        { status: 400 },
      );
    }

    if (!isChief && trackId !== "general" && trackId !== assigned) {
      return NextResponse.json(
        { error: `You can only mark attendance for "${trackTitleFor(assigned)}".` },
        { status: 403 },
      );
    }

    const attendance = await markParticipantAttendance({
      participantKey,
      memberId: String(body.memberId ?? ""),
      registrationId: String(body.registrationId ?? ""),
      fullName,
      trackId: isChief ? trackId : assigned,
      checkedInBy: auth.admin.adminId,
    });

    const roster = await listAttendanceRoster(assigned);
    return NextResponse.json(
      { attendance, roster },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Attendance mark error:", error);
    return NextResponse.json({ error: "Unable to mark attendance." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const assigned = auth.admin.assignedTrackId || "all";
  const url = new URL(request.url);
  const participantKey = url.searchParams.get("participantKey") || "";
  if (!participantKey.trim()) {
    return NextResponse.json({ error: "participantKey is required." }, { status: 400 });
  }

  await unmarkParticipantAttendance(participantKey);
  return NextResponse.json(
    { ok: true, roster: await listAttendanceRoster(assigned) },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
