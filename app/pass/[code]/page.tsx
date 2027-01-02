import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, CheckCircle2, Lock, ShieldCheck, UserRound } from "lucide-react";
import { ClickableProfileQr, TrackEventQrList, type PassTrackQrItem } from "@/components/PassQrGallery";
import ThemeToggle from "@/components/ThemeToggle";
import { tracks } from "@/data/tracks";
import { ADMIN_SESSION_COOKIE_NAME } from "@/lib/adminAuth";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  getAdminBySessionToken,
  getUserBySessionToken,
  lookupParticipantForAttendance,
  type ParticipantLookupResult,
  type PublicAdmin,
  type PublicUser,
} from "@/lib/db";
import {
  buildCoordPassToken,
  buildMemberPassToken,
  verifyPassToken,
  type SignedCoordPass,
} from "@/lib/pass-token";
import { buildEventQrPayload, getPublicPassOrigin } from "@/lib/pass-url";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Participant Profile & Pass — SPARKVERSE",
  description: "Verified Sparkverse 2027 participant profile pass.",
};

export default async function ParticipantPassPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ d?: string }>;
}) {
  const { code } = await params;
  const sp = await searchParams;
  const decoded = decodeURIComponent(code || "").trim();
  const rawToken = typeof sp.d === "string" ? sp.d : "";
  const origin = getPublicPassOrigin();
  const looksLikeEventId = /^SV-\d{4}-/i.test(decoded) || /^SVEVT:/i.test(decoded);

  // Check current viewer sessions (student & coordinator) in parallel
  const cookieStore = await cookies();
  const studentToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const adminToken = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;

  const [sessionUser, sessionAdmin] = await Promise.all([
    getUserBySessionToken(studentToken).catch(() => null as PublicUser | null),
    getAdminBySessionToken(adminToken).catch(() => null as PublicAdmin | null),
  ]);

  let lookup: ParticipantLookupResult = {
    found: false,
    participantKey: "",
    memberId: "",
    registrationId: "",
    user: null,
    registrations: [],
    attendance: null,
  };
  let coordPass: SignedCoordPass | null = null;

  try {
    lookup = await lookupParticipantForAttendance(decoded);
  } catch (err) {
    console.error("ParticipantPassPage lookup fallback:", err);
  }

  // Fallback 1: Verify signed ?d=<svp1...> token (only allow public member/coord profile passes)
  if (!lookup.found && rawToken) {
    const verified = verifyPassToken(rawToken);
    if (verified) {
      if (verified.t === "coord") {
        coordPass = verified;
      } else if (verified.t === "member") {
        lookup = {
          found: true,
          participantKey: verified.mid,
          memberId: verified.mid,
          registrationId: "",
          user: {
            userId: verified.mid,
            memberId: verified.mid,
            fullName: verified.fn,
            email: verified.em,
            mobileNumber: verified.mb,
            department: verified.dp,
            yearOfStudy: verified.yr,
            studentId: verified.sid,
            collegeName: verified.cl || "",
            createdAt: "",
          },
          registrations: [],
          attendance: null,
        };
      }
    }
  }

  // Fallback 2: Logged-in student viewing their own Spark ID
  if (!lookup.found && !coordPass && sessionUser && sessionUser.memberId.toUpperCase() === decoded.toUpperCase()) {
    lookup = {
      found: true,
      participantKey: sessionUser.memberId,
      memberId: sessionUser.memberId,
      registrationId: "",
      user: sessionUser,
      registrations: [],
      attendance: null,
    };
  }

  // Coordinator Pass View
  if (coordPass) {
    const scopeLabel =
      coordPass.sc === "all"
        ? "All Tracks (Chief Admin)"
        : tracks.find((t) => t.id === coordPass!.sc)?.title || coordPass.sc;
    const coordToken = buildCoordPassToken({
      adminId: coordPass.aid,
      name: coordPass.fn,
      role: coordPass.rl,
      email: coordPass.em,
      assignedTrackId: coordPass.sc,
    });
    const coordUrl = `${origin}/pass/${encodeURIComponent(coordPass.aid)}?d=${encodeURIComponent(coordToken)}`;
    const coordQr = await QRCode.toDataURL(coordUrl, {
      width: 380,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#071421", light: "#ffffff" },
    });

    return (
      <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)", padding: "24px 16px 64px" }}>
        <div style={{ maxWidth: "740px", margin: "0 auto" }}>
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
            <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.88rem", fontWeight: 600, color: "var(--blue)" }}>
              <ArrowLeft size={16} />
              <span>Back to Sparkverse</span>
            </Link>
            <ThemeToggle />
          </header>

          <div style={{ padding: "28px", borderRadius: "18px", border: "1px solid var(--line)", background: "var(--surface)" }}>
            <div className="pass-hero-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 236px", gap: "24px", alignItems: "center" }}>
              <div>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", fontWeight: 700, letterSpacing: "0.08em", color: "var(--blue)", marginBottom: "8px" }}>
                  <ShieldCheck size={14} />
                  <span>SPARKVERSE · VERIFIED COORDINATOR</span>
                </div>
                <h1 style={{ margin: "0 0 8px", fontSize: "1.85rem", fontWeight: 800 }}>{coordPass.fn}</h1>
                <p style={{ margin: "0 0 12px", color: "var(--muted)", fontWeight: 600 }}>{coordPass.rl}</p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                  <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.78rem", fontWeight: 700, background: "rgba(0,157,255,0.14)", color: "var(--blue)" }}>
                    {coordPass.aid}
                  </span>
                  <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.78rem", fontWeight: 700, background: "rgba(20,241,201,0.14)", color: "var(--mint)" }}>
                    Scope: {scopeLabel}
                  </span>
                </div>
                <div style={{ fontSize: "0.92rem", color: "var(--muted)" }}>{coordPass.em}</div>
              </div>

              <ClickableProfileQr
                qrDataUrl={coordQr}
                memberId={coordPass.aid}
                fullName={coordPass.fn}
                subtitle={`${coordPass.rl} · ${scopeLabel}`}
                badge="COORDINATOR QR"
                note="Tap QR to open fullscreen coordinator identity card."
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Determine authorization for Event / Track QRs:
  // - Google Lens / unauthenticated visitors can see ONLY the person's Profile QR & profile details.
  // - Only the owning logged-in student OR a logged-in Track Coordinator / Chief Admin can see Event QRs.
  const ownerMemberId = lookup.memberId || lookup.user?.memberId || "";
  const ownerEmail = (lookup.user?.email || lookup.registrations[0]?.email || "").toLowerCase();
  const isOwnerStudent = Boolean(
    sessionUser &&
      ((ownerMemberId && sessionUser.memberId.toUpperCase() === ownerMemberId.toUpperCase()) ||
        (ownerEmail && sessionUser.email.toLowerCase() === ownerEmail)),
  );
  const isAuthorizedCoord = Boolean(sessionAdmin);
  const isChiefAdmin = Boolean(sessionAdmin && (sessionAdmin.assignedTrackId || "all") === "all");
  const canViewEventQrs = isOwnerStudent || isAuthorizedCoord;

  // Block public Google Lens access when someone opens an Event Registration ID URL directly
  if ((looksLikeEventId || lookup.isEventQr) && !canViewEventQrs) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)", padding: "24px 16px 64px" }}>
        <div style={{ maxWidth: "620px", margin: "0 auto" }}>
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
            <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.88rem", fontWeight: 600, color: "var(--blue)" }}>
              <ArrowLeft size={16} />
              <span>Back to Sparkverse</span>
            </Link>
            <ThemeToggle />
          </header>

          <div style={{ padding: "36px 24px", borderRadius: "18px", border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                margin: "0 auto 14px",
                borderRadius: "16px",
                display: "grid",
                placeItems: "center",
                background: "rgba(192, 132, 252, 0.14)",
                color: "#c084fc",
              }}
            >
              <Lock size={26} />
            </div>
            <h1 style={{ margin: "0 0 10px", fontSize: "1.5rem", fontWeight: 800 }}>
              Coordinator-Only Event Pass
            </h1>
            <p style={{ margin: "0 auto 20px", maxWidth: "460px", color: "var(--muted)", lineHeight: 1.55 }}>
              Event QRs can only be scanned and verified by the assigned Track Coordinator inside the Coordinator Portal.
              Google Lens can only view a participant&apos;s public Profile QR.
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
              <Link
                href="/admin"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 18px",
                  borderRadius: "10px",
                  background: "var(--blue)",
                  color: "#ffffff",
                  fontWeight: 700,
                  fontSize: "0.88rem",
                  textDecoration: "none",
                }}
              >
                <ShieldCheck size={15} />
                <span>Open Coordinator Portal</span>
              </Link>
              <Link
                href="/"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 18px",
                  borderRadius: "10px",
                  border: "1px solid var(--line)",
                  color: "var(--ink)",
                  fontWeight: 600,
                  fontSize: "0.88rem",
                  textDecoration: "none",
                }}
              >
                <span>Go Home</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const profile = lookup.found
    ? {
        fullName: lookup.user?.fullName || lookup.registrations[0]?.fullName || "Participant",
        email: lookup.user?.email || lookup.registrations[0]?.email || "—",
        mobileNumber: lookup.user?.mobileNumber || lookup.registrations[0]?.mobileNumber || "—",
        department: lookup.user?.department || lookup.registrations[0]?.department || "—",
        yearOfStudy: lookup.user?.yearOfStudy || lookup.registrations[0]?.yearOfStudy || "—",
        studentId: lookup.user?.studentId || lookup.registrations[0]?.studentId || "—",
        collegeName: lookup.user?.collegeName || lookup.registrations[0]?.collegeName || "",
      }
    : null;

  // Profile QR ALWAYS encodes ONLY the person's Spark ID profile (Google Lens safe!)
  const profileCode = lookup.memberId || decoded;
  let profileQrDataUrl = "";
  const visibleTrackItems: PassTrackQrItem[] = [];

  if (lookup.found && profile) {
    const memberToken = buildMemberPassToken({
      memberId: profileCode,
      fullName: profile.fullName,
      email: profile.email,
      mobileNumber: profile.mobileNumber === "—" ? "" : profile.mobileNumber,
      department: profile.department,
      yearOfStudy: profile.yearOfStudy,
      studentId: profile.studentId,
      collegeName: profile.collegeName,
    });
    const profilePassUrl = `${origin}/pass/${encodeURIComponent(profileCode)}?d=${encodeURIComponent(memberToken)}`;

    try {
      profileQrDataUrl = await QRCode.toDataURL(profilePassUrl, {
        width: 420,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#071421", light: "#ffffff" },
      });
    } catch (err) {
      console.error("Profile QR generation failed:", err);
    }

    // Only build Event / Track QRs for the logged-in student owner or assigned coordinator
    if (canViewEventQrs) {
      const scopedRegs =
        isAuthorizedCoord && !isChiefAdmin && !isOwnerStudent
          ? lookup.registrations.filter((r) => r.trackId === sessionAdmin!.assignedTrackId)
          : lookup.registrations;

      for (const reg of scopedRegs) {
        try {
          const evtPayload = buildEventQrPayload({
            registrationId: reg.registrationId,
            trackId: reg.trackId,
            memberId: lookup.memberId || undefined,
          });
          const qrDataUrl = await QRCode.toDataURL(evtPayload, {
            width: 420,
            margin: 2,
            errorCorrectionLevel: "H",
            color: { dark: "#071421", light: "#ffffff" },
          });
          visibleTrackItems.push({
            registrationId: reg.registrationId,
            trackId: reg.trackId,
            trackTitle: reg.trackTitle,
            participationType: reg.participationType,
            teamSize: reg.teamSize,
            teamName: reg.teamName,
            teamMembers: reg.teamMembers,
            qrDataUrl,
          });
        } catch {
          // ignore single track QR failure
        }
      }
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--ink)", padding: "24px 16px 64px" }}>
      <div style={{ maxWidth: "780px", margin: "0 auto" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
          <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "0.88rem", fontWeight: 600, color: "var(--blue)" }}>
            <ArrowLeft size={16} />
            <span>Back to Sparkverse</span>
          </Link>
          <ThemeToggle />
        </header>

        {!lookup.found || !profile ? (
          <div style={{ padding: "28px", borderRadius: "16px", border: "1px solid var(--line)", background: "var(--surface)", textAlign: "center" }}>
            <h1 style={{ margin: "0 0 8px", fontSize: "1.4rem" }}>Pass Not Found</h1>
            <p style={{ margin: 0, color: "var(--muted)" }}>
              No participant record was found for code <strong>{decoded}</strong>.
            </p>
          </div>
        ) : (
          <div style={{ padding: "28px", borderRadius: "18px", border: "1px solid var(--line)", background: "var(--surface)", boxShadow: "0 18px 48px rgba(0, 0, 0, 0.14)" }}>
            {/* Top: Name + Profile QR (Google Lens shows ONLY this profile) */}
            <div className="pass-hero-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 236px", gap: "24px", alignItems: "center", paddingBottom: "22px", borderBottom: "1px solid var(--line)", marginBottom: "22px" }}>
              <div>
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.75rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--blue)", marginBottom: "8px" }}>
                  <ShieldCheck size={14} />
                  <span>SPARKVERSE 2027 · VERIFIED PROFILE</span>
                </div>
                <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.6rem, 3.2vw, 2.1rem)", fontWeight: 800 }}>
                  {profile.fullName}
                </h1>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                  {lookup.memberId && (
                    <span style={{ padding: "5px 11px", borderRadius: "999px", fontSize: "0.8rem", fontWeight: 700, background: "rgba(0, 157, 255, 0.14)", color: "var(--blue)" }}>
                      Spark ID: {lookup.memberId}
                    </span>
                  )}
                  <span style={{ padding: "5px 11px", borderRadius: "999px", fontSize: "0.8rem", fontWeight: 600, background: "rgba(255, 255, 255, 0.06)", color: "var(--muted)" }}>
                    {profile.department} · {profile.yearOfStudy}
                  </span>
                </div>

                <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", padding: "10px 14px", borderRadius: "10px", border: "1px solid var(--line)", background: "var(--bg)" }}>
                  <UserRound size={18} style={{ color: "var(--blue)" }} />
                  <div>
                    <div style={{ fontSize: "0.7rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                      Public Profile Pass
                    </div>
                    <strong style={{ fontSize: "0.94rem", color: "var(--ink)" }}>
                      Google Lens shows profile only
                    </strong>
                  </div>
                </div>
              </div>

              {profileQrDataUrl && (
                <ClickableProfileQr
                  qrDataUrl={profileQrDataUrl}
                  memberId={profileCode}
                  fullName={profile.fullName}
                  subtitle={`${profile.department} · ${profile.yearOfStudy}`}
                  badge="PROFILE QR · GOOGLE LENS"
                  note="Scan with Google Lens to see this participant's full profile only. Event QRs are private to track coordinators."
                />
              )}
            </div>

            {/* Full Profile Details */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "14px", marginBottom: "24px" }}>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Contact Number</div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.mobileNumber}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Email Address</div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600, wordBreak: "break-word" }}>{profile.email}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Department &amp; Year</div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>
                  {profile.department} · {profile.yearOfStudy}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Roll Number / Student ID</div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.studentId}</div>
              </div>
              {profile.collegeName && (
                <div>
                  <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Institution</div>
                  <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.collegeName}</div>
                </div>
              )}
              {canViewEventQrs && (
                <div>
                  <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>Attendance Status</div>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.95rem", fontWeight: 700, color: lookup.attendance ? "var(--mint)" : "var(--muted)" }}>
                    <CheckCircle2 size={15} />
                    <span>
                      {lookup.attendance
                        ? `Checked In (${new Date(lookup.attendance.checkedInAt).toLocaleString()})`
                        : "Pending Check-In"}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Registered Track Event QRs — VISIBLE ONLY to owning logged-in student or coordinator */}
            {canViewEventQrs ? (
              visibleTrackItems.length > 0 && (
                <div style={{ paddingTop: "20px", borderTop: "1px solid var(--line)" }}>
                  <h2 style={{ fontSize: "0.9rem", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", margin: "0 0 4px" }}>
                    Registered Event Tracks ({visibleTrackItems.length})
                  </h2>
                  <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "var(--muted)" }}>
                    Tap any track below to show its Event QR fullscreen for the assigned track coordinator to scan.
                  </p>
                  <TrackEventQrList
                    items={visibleTrackItems}
                    memberId={lookup.memberId}
                    fullName={profile.fullName}
                  />
                </div>
              )
            ) : (
              <div
                style={{
                  paddingTop: "18px",
                  borderTop: "1px solid var(--line)",
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  fontSize: "0.84rem",
                  color: "var(--muted)",
                }}
              >
                <Lock size={15} style={{ flexShrink: 0, color: "#c084fc" }} />
                <span>
                  Registered track Event QRs are hidden on public Google Lens scans and can only be viewed by this participant (when signed in) or verified by the assigned Track Coordinator.
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
