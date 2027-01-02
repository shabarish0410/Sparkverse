"use client";

import { useState } from "react";
import { Lock, Maximize2, QrCode, Users, UserRound } from "lucide-react";
import FullscreenQrModal, { type FullscreenQrItem } from "@/components/FullscreenQrModal";
import PassQrActions from "@/components/PassQrActions";

export interface PassTrackQrItem {
  registrationId: string;
  trackId: string;
  trackTitle: string;
  participationType: string;
  teamSize: number;
  teamName: string | null;
  teamMembers: string | null;
  qrDataUrl: string;
}

export function ClickableProfileQr({
  qrDataUrl,
  memberId,
  fullName,
  subtitle,
  badge = "PROFILE QR · GOOGLE LENS",
  coordinatorOnly = false,
  note = "Scan with Google Lens to view the verified participant profile only.",
}: {
  qrDataUrl: string;
  memberId: string;
  fullName: string;
  subtitle?: string;
  badge?: string;
  coordinatorOnly?: boolean;
  note?: string;
}) {
  const [expanded, setExpanded] = useState<FullscreenQrItem | null>(null);

  const openModal = () =>
    setExpanded({
      qrDataUrl,
      badge,
      title: fullName,
      subtitle,
      code: memberId,
      note,
      fileName: `Sparkverse_${memberId}`,
      coordinatorOnly,
    });

  return (
    <>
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
            color: coordinatorOnly ? "#c084fc" : "var(--blue)",
            marginBottom: "8px",
          }}
        >
          {coordinatorOnly ? <Lock size={13} /> : <QrCode size={13} />}
          <span>{badge}</span>
        </div>

        <button
          type="button"
          onClick={openModal}
          aria-label={`Open fullscreen QR code for ${fullName}`}
          style={{
            position: "relative",
            background: "#ffffff",
            padding: "8px",
            borderRadius: "12px",
            border: "none",
            display: "inline-block",
            cursor: "pointer",
          }}
        >
          <img
            src={qrDataUrl}
            alt={`Profile QR code for ${memberId}`}
            style={{ width: "176px", height: "176px", display: "block" }}
          />
          <span
            style={{
              position: "absolute",
              right: "10px",
              bottom: "10px",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px 7px",
              borderRadius: "999px",
              background: "rgba(7, 20, 33, 0.82)",
              color: "#ffffff",
              fontSize: "0.66rem",
              fontWeight: 700,
            }}
          >
            <Maximize2 size={10} /> Expand
          </span>
        </button>

        <div
          style={{
            fontSize: "0.76rem",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            color: "var(--muted)",
            marginTop: "6px",
            wordBreak: "break-all",
          }}
        >
          {memberId}
        </div>
        <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: "3px" }}>
          Tap QR for fullscreen
        </div>
        <PassQrActions qrDataUrl={qrDataUrl} fileName={`Sparkverse_${memberId}`} />
      </div>

      <FullscreenQrModal item={expanded} onClose={() => setExpanded(null)} />
    </>
  );
}

export function TrackEventQrList({
  items,
  memberId,
  fullName,
}: {
  items: PassTrackQrItem[];
  memberId: string;
  fullName: string;
}) {
  const [expanded, setExpanded] = useState<FullscreenQrItem | null>(null);

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {items.map((reg) => {
          const isTeam = reg.participationType === "team";
          const countLabel = isTeam
            ? `Team (${Math.max(2, reg.teamSize)} participants${reg.teamName ? ` · ${reg.teamName}` : ""})`
            : "Individual (1 participant)";

          const openTrackModal = () =>
            setExpanded({
              qrDataUrl: reg.qrDataUrl,
              badge: "EVENT QR · COORDINATOR ONLY",
              title: reg.trackTitle,
              subtitle: `${fullName}${memberId ? ` · ${memberId}` : ""}`,
              code: reg.registrationId,
              meta: `${countLabel}${reg.teamMembers ? ` • Members: ${reg.teamMembers}` : ""}`,
              note: "Only the assigned Track Coordinator can scan and verify this Event QR. Google Lens does not reveal event pass details.",
              fileName: `Sparkverse_${reg.trackId}_${reg.registrationId}`,
              coordinatorOnly: true,
            });

          return (
            <button
              key={reg.registrationId}
              type="button"
              onClick={openTrackModal}
              style={{
                width: "100%",
                textAlign: "left",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "14px",
                flexWrap: "wrap",
                padding: "16px",
                borderRadius: "14px",
                border: "1px solid var(--line)",
                background: "var(--bg)",
                color: "var(--ink)",
                cursor: "pointer",
                transition: "border-color 0.16s ease, transform 0.16s ease",
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    fontSize: "0.68rem",
                    fontWeight: 700,
                    letterSpacing: "0.07em",
                    textTransform: "uppercase",
                    color: "#c084fc",
                    marginBottom: "6px",
                  }}
                >
                  <Lock size={11} />
                  <span>Coordinator-Only Event QR · Tap for Fullscreen</span>
                </div>
                <strong style={{ display: "block", fontSize: "1.08rem", color: "var(--ink)" }}>
                  {reg.trackTitle}
                </strong>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.84rem",
                    color: "var(--blue)",
                    marginTop: "4px",
                    fontWeight: 600,
                  }}
                >
                  {isTeam ? <Users size={14} /> : <UserRound size={14} />}
                  <span>
                    {reg.registrationId} · {countLabel}
                  </span>
                </span>
                {reg.teamMembers && (
                  <span
                    style={{
                      display: "block",
                      fontSize: "0.82rem",
                      color: "var(--muted)",
                      marginTop: "4px",
                    }}
                  >
                    Team Members: {reg.teamMembers}
                  </span>
                )}
              </div>

              {reg.qrDataUrl && (
                <div
                  style={{
                    position: "relative",
                    background: "#ffffff",
                    padding: "7px",
                    borderRadius: "10px",
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={reg.qrDataUrl}
                    alt={`Event QR for ${reg.trackTitle}`}
                    style={{ width: "92px", height: "92px", display: "block" }}
                  />
                  <span
                    style={{
                      position: "absolute",
                      right: "6px",
                      bottom: "6px",
                      width: "22px",
                      height: "22px",
                      borderRadius: "999px",
                      background: "rgba(7,20,33,0.85)",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    <Maximize2 size={11} />
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <FullscreenQrModal item={expanded} onClose={() => setExpanded(null)} />
    </>
  );
}
