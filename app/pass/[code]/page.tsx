import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, CheckCircle2, QrCode, ShieldCheck, UserRound, Users } from "lucide-react";
import PassQrActions from "@/components/PassQrActions";
import ThemeToggle from "@/components/ThemeToggle";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  getUserBySessionToken,
  lookupParticipantForAttendance,
  type ParticipantLookupResult,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Participant Pass & QR — SPARKVERSE",
  description: "Verified Sparkverse 2027 participant pass, scannable QR code, team size, and profile details.",
};

async function resolveOrigin(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    const proto = h.get("x-forwarded-proto") || (host?.includes("localhost") ? "http" : "https");
    if (host) return `${proto}://${host}`;
  } catch {
    // fallback below
  }
  return process.env.NEXT_PUBLIC_SITE_URL || "https://sparkversee.vercel.app";
}

export default async function ParticipantPassPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decoded = decodeURIComponent(code || "").trim();
  const origin = await resolveOrigin();

  let lookup: ParticipantLookupResult = {
    found: false,
    participantKey: "",
    memberId: "",
    registrationId: "",
    user: null,
    registrations: [],
    attendance: null,
  };

  try {
    lookup = lookupParticipantForAttendance(decoded);
  } catch (err) {
    console.error("ParticipantPassPage lookup fallback:", err);
  }

  // Fallback to signed-in student's session cookie if their /tmp container doesn't hold the row
  if (!lookup.found) {
    try {
      const cookieStore = await cookies();
      const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      const sessionUser = getUserBySessionToken(token);
      if (sessionUser && sessionUser.memberId.toUpperCase() === decoded.toUpperCase()) {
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
    } catch (err) {
      console.error("ParticipantPassPage session fallback:", err);
    }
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

  const primaryReg = lookup.registrations[0];
  const participantCount = primaryReg
    ? primaryReg.participationType === "team"
      ? primaryReg.teamSize || 2
      : 1
    : 1;

  // Build Google Lens-scannable URL QR code (opens this exact live verified pass page)
  const mainPassUrl = `${origin}/pass/${encodeURIComponent(decoded)}`;
  let mainQrDataUrl = "";
  const taskQrMap: Record<string, string> = {};

  if (lookup.found) {
    try {
      mainQrDataUrl = await QRCode.toDataURL(mainPassUrl, {
        width: 360,
        margin: 2,
        errorCorrectionLevel: "H",
        color: { dark: "#071421", light: "#ffffff" },
      });
    } catch (err) {
      console.error("Main QR generation failed:", err);
    }

    for (const reg of lookup.registrations) {
      try {
        taskQrMap[reg.registrationId] = await QRCode.toDataURL(
          `${origin}/pass/${encodeURIComponent(reg.registrationId)}`,
          {
            width: 240,
            margin: 2,
            errorCorrectionLevel: "M",
            color: { dark: "#071421", light: "#ffffff" },
          },
        );
      } catch {
        // ignore single task QR failure
      }
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
        color: "var(--ink)",
        padding: "24px 16px 64px",
      }}
    >
      <div style={{ maxWidth: "780px", margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            marginBottom: "24px",
          }}
        >
          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "var(--blue)",
            }}
          >
            <ArrowLeft size={16} />
            <span>Back to Sparkverse</span>
          </Link>
          <ThemeToggle />
        </header>

        {!lookup.found || !profile ? (
          <div
            style={{
              padding: "28px",
              borderRadius: "16px",
              border: "1px solid var(--line)",
              background: "var(--surface)",
              textAlign: "center",
            }}
          >
            <h1 style={{ margin: "0 0 8px", fontSize: "1.4rem" }}>Pass Not Found</h1>
            <p style={{ margin: 0, color: "var(--muted)" }}>
              No participant record was found for code <strong>{decoded}</strong>.
            </p>
          </div>
        ) : (
          <div
            style={{
              padding: "28px",
              borderRadius: "18px",
              border: "1px solid var(--line)",
              background: "var(--surface)",
              boxShadow: "0 18px 48px rgba(0, 0, 0, 0.14)",
            }}
          >
            {/* Top Row: Identity + Google Lens Scannable QR Code */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr) 230px",
                gap: "24px",
                alignItems: "center",
                paddingBottom: "22px",
                borderBottom: "1px solid var(--line)",
                marginBottom: "22px",
              }}
              className="pass-hero-grid"
            >
              <div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "var(--blue)",
                    marginBottom: "8px",
                  }}
                >
                  <ShieldCheck size={14} />
                  <span>SPARKVERSE 2027 · VERIFIED PASS</span>
                </div>
                <h1 style={{ margin: "0 0 10px", fontSize: "clamp(1.5rem, 3vw, 2rem)", fontWeight: 800 }}>
                  {profile.fullName}
                </h1>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                  {lookup.memberId && (
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        background: "rgba(0, 157, 255, 0.14)",
                        color: "var(--blue)",
                      }}
                    >
                      Spark ID: {lookup.memberId}
                    </span>
                  )}
                  {lookup.registrationId && (
                    <span
                      style={{
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        background: "rgba(192, 132, 252, 0.16)",
                        color: "#c084fc",
                      }}
                    >
                      Task ID: {lookup.registrationId}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    border: "1px solid var(--line)",
                    background: "var(--bg)",
                  }}
                >
                  {participantCount > 1 ? <Users size={18} style={{ color: "var(--blue)" }} /> : <UserRound size={18} style={{ color: "var(--blue)" }} />}
                  <div>
                    <div style={{ fontSize: "0.7rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                      Participants
                    </div>
                    <strong style={{ fontSize: "1rem", color: "var(--ink)" }}>
                      {participantCount} {participantCount === 1 ? "Participant (Individual)" : "Participants (Team)"}
                    </strong>
                  </div>
                </div>
              </div>

              {mainQrDataUrl && (
                <div
                  style={{
                    textAlign: "center",
                    padding: "14px",
                    borderRadius: "14px",
                    background: "var(--bg)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "0.7rem",
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: "var(--blue)",
                      marginBottom: "8px",
                    }}
                  >
                    <QrCode size={13} />
                    <span>Scan with Google Lens</span>
                  </div>
                  <div
                    style={{
                      background: "#ffffff",
                      padding: "8px",
                      borderRadius: "10px",
                      display: "inline-block",
                    }}
                  >
                    <img
                      src={mainQrDataUrl}
                      alt={`Verified QR code for ${decoded}`}
                      style={{ width: "176px", height: "176px", display: "block" }}
                    />
                  </div>
                  <div
                    style={{
                      fontSize: "0.74rem",
                      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                      color: "var(--muted)",
                      marginTop: "6px",
                      wordBreak: "break-all",
                    }}
                  >
                    {decoded}
                  </div>
                  <PassQrActions qrDataUrl={mainQrDataUrl} fileName={`Sparkverse_${decoded}`} />
                </div>
              )}
            </div>

            {/* Profile Details */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: "14px",
                marginBottom: "22px",
              }}
            >
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                  Contact Number
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.mobileNumber}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                  Email Address
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600, wordBreak: "break-word" }}>{profile.email}</div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                  Department &amp; Year
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>
                  {profile.department} · {profile.yearOfStudy}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                  Roll Number / Student ID
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.studentId}</div>
              </div>
              {profile.collegeName && (
                <div>
                  <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                    Institution
                  </div>
                  <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>{profile.collegeName}</div>
                </div>
              )}
              <div>
                <div style={{ fontSize: "0.74rem", textTransform: "uppercase", color: "var(--muted)", fontWeight: 700 }}>
                  Attendance Status
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.95rem",
                    fontWeight: 700,
                    color: lookup.attendance ? "var(--mint)" : "var(--muted)",
                  }}
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {lookup.attendance
                      ? `Checked In (${new Date(lookup.attendance.checkedInAt).toLocaleString()})`
                      : "Pending Check-In"}
                  </span>
                </div>
              </div>
            </div>

            {/* Registered Event Tasks — each with its own Google Lens-scannable QR */}
            {lookup.registrations.length > 0 && (
              <div>
                <h2 style={{ fontSize: "0.9rem", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--muted)", margin: "0 0 10px" }}>
                  Registered Event Tasks ({lookup.registrations.length})
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {lookup.registrations.map((reg) => (
                    <div
                      key={reg.registrationId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "14px",
                        flexWrap: "wrap",
                        padding: "14px",
                        borderRadius: "12px",
                        border: "1px solid var(--line)",
                        background: "var(--bg)",
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ display: "block", fontSize: "1rem" }}>{reg.trackTitle}</strong>
                        <span style={{ display: "block", fontSize: "0.84rem", color: "var(--blue)", marginTop: "2px" }}>
                          {reg.registrationId} ·{" "}
                          {reg.participationType === "team"
                            ? `Team Participation (${reg.teamSize} participants${reg.teamName ? ` · ${reg.teamName}` : ""})`
                            : "Individual Participation (1 participant)"}
                        </span>
                        {reg.teamMembers && (
                          <span style={{ display: "block", fontSize: "0.82rem", color: "var(--muted)", marginTop: "4px" }}>
                            Team Members: {reg.teamMembers}
                          </span>
                        )}
                      </div>
                      {taskQrMap[reg.registrationId] && (
                        <div
                          style={{
                            background: "#ffffff",
                            padding: "5px",
                            borderRadius: "8px",
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={taskQrMap[reg.registrationId]}
                            alt={`Task QR for ${reg.trackTitle}`}
                            style={{ width: "84px", height: "84px", display: "block" }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
