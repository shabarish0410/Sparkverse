"use client";

import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Maximize2,
  QrCode,
  RefreshCw,
  Search,
  Upload,
  UserCheck,
  UserRound,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { tracks as allTracks } from "@/data/tracks";
import type { ParticipantLookupResult, RosterEntry } from "@/lib/db";

interface AttendanceStats {
  totalRegistrations: number;
  totalParticipants: number;
  checkedInCount: number;
  pendingCount: number;
}

interface AttendanceScannerPanelProps {
  assignedTrackId?: string;
  onStatus: (msg: string, isError?: boolean) => void;
}

export default function AttendanceScannerPanel({
  assignedTrackId = "all",
  onStatus,
}: AttendanceScannerPanelProps) {
  const isChief = !assignedTrackId || assignedTrackId === "all";
  const trackTitle = isChief
    ? "All Tracks (Chief Admin)"
    : allTracks.find((t) => t.id === assignedTrackId)?.title || assignedTrackId;

  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [stats, setStats] = useState<AttendanceStats>({
    totalRegistrations: 0,
    totalParticipants: 0,
    checkedInCount: 0,
    pendingCount: 0,
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [lookup, setLookup] = useState<ParticipantLookupResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [autoCheckIn, setAutoCheckIn] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const scanningPausedRef = useRef<boolean>(false);

  const fetchRoster = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/attendance", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        roster?: RosterEntry[];
        stats?: AttendanceStats;
      };
      if (data.roster) setRoster(data.roster);
      if (data.stats) setStats(data.stats);
    } catch {
      // ignore network error
    }
  }, []);

  useEffect(() => {
    fetchRoster();
  }, [fetchRoster]);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const closeFullscreenScanner = useCallback(() => {
    stopCamera();
    scanningPausedRef.current = false;
    setScannerOpen(false);
    setCameraError(null);
    setScanError(null);
  }, [stopCamera]);

  useEffect(() => {
    if (!scannerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeFullscreenScanner();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [scannerOpen, closeFullscreenScanner]);

  useEffect(() => stopCamera, [stopCamera]);

  const markPresent = useCallback(
    async (
      payload: {
        participantKey: string;
        memberId: string;
        registrationId: string;
        fullName: string;
        trackId: string;
      },
      silent = false,
    ) => {
      try {
        const res = await fetch("/api/admin/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          attendance?: ParticipantLookupResult["attendance"];
          roster?: RosterEntry[];
          error?: string;
        };
        if (!res.ok) {
          onStatus(data.error || "Unable to mark attendance.", true);
          return;
        }
        if (data.roster) {
          setRoster(data.roster);
          const present = data.roster.filter((r) => Boolean(r.checkedInAt)).length;
          setStats((prev) => ({
            ...prev,
            checkedInCount: present,
            pendingCount: Math.max(0, data.roster!.length - present),
          }));
        }
        setLookup((prev) => (prev ? { ...prev, attendance: data.attendance ?? null } : prev));
        if (!silent) onStatus(`Marked ${payload.fullName} as Present.`);
      } catch {
        onStatus("Network error while marking attendance.", true);
      }
    },
    [onStatus],
  );

  const undoCheckIn = async (participantKey: string, fullName: string) => {
    try {
      const res = await fetch(
        `/api/admin/attendance?participantKey=${encodeURIComponent(participantKey)}`,
        { method: "DELETE", credentials: "same-origin" },
      );
      const data = (await res.json()) as { roster?: RosterEntry[] };
      if (res.ok) {
        if (data.roster) {
          setRoster(data.roster);
          const present = data.roster.filter((r) => Boolean(r.checkedInAt)).length;
          setStats((prev) => ({
            ...prev,
            checkedInCount: present,
            pendingCount: Math.max(0, data.roster!.length - present),
          }));
        }
        setLookup((prev) =>
          prev && prev.participantKey === participantKey ? { ...prev, attendance: null } : prev,
        );
        onStatus(`Cleared attendance for ${fullName}.`);
      }
    } catch {
      onStatus("Unable to update attendance.", true);
    }
  };

  const performLookup = useCallback(
    async (rawCode: string, fromScanner = false) => {
      const clean = rawCode.trim();
      if (!clean) return;
      setLoadingLookup(true);
      setScanError(null);
      if (fromScanner) {
        scanningPausedRef.current = true;
      }
      try {
        const res = await fetch(`/api/admin/attendance?code=${encodeURIComponent(clean)}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = (await res.json()) as {
          result?: ParticipantLookupResult | null;
          error?: string;
          wrongTrack?: boolean;
        };
        if (!res.ok || !data.result) {
          const errMsg = data.error || "Lookup failed.";
          setLookup(null);
          setScanError(errMsg);
          onStatus(errMsg, true);
          return;
        }
        setLookup(data.result);
        if (!data.result.found) {
          const msg = `No participant found matching "${clean}".`;
          setScanError(msg);
          onStatus(msg, true);
        } else if (autoCheckIn && !data.result.attendance) {
          const fullName =
            data.result.user?.fullName || data.result.registrations[0]?.fullName || "Participant";
          const trackId = data.result.registrations[0]?.trackId || assignedTrackId || "general";
          await markPresent({
            participantKey: data.result.participantKey,
            memberId: data.result.memberId,
            registrationId: data.result.registrationId,
            fullName,
            trackId,
          });
        }
      } catch {
        const msg = "Network error during QR lookup.";
        setScanError(msg);
        onStatus(msg, true);
      } finally {
        setLoadingLookup(false);
      }
    },
    [assignedTrackId, autoCheckIn, markPresent, onStatus],
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported in this browser. Use QR Image Upload or Manual ID Lookup below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (
          !scanningPausedRef.current &&
          video &&
          canvas &&
          video.readyState === video.HAVE_ENOUGH_DATA
        ) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: "attemptBoth",
            });
            if (decoded?.data) {
              scanningPausedRef.current = true;
              setCodeInput(decoded.data);
              performLookup(decoded.data, true);
            }
          }
        }
        if (streamRef.current) {
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      };
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setCameraError("Camera permission denied or unavailable. Use Upload QR Image instead.");
      stopCamera();
    }
  }, [performLookup, stopCamera]);

  const openFullscreenScanner = async () => {
    setLookup(null);
    setScanError(null);
    setCameraError(null);
    scanningPausedRef.current = false;
    setScannerOpen(true);
    await startCamera();
  };

  const handleRescan = () => {
    setLookup(null);
    setScanError(null);
    scanningPausedRef.current = false;
    if (!cameraActive && scannerOpen) {
      startCamera();
    }
  };

  const handleQrImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "attemptBoth",
        });
        if (!decoded?.data) {
          const msg = "Could not detect a valid QR code in that image.";
          setScanError(msg);
          onStatus(msg, true);
        } else {
          setCodeInput(decoded.data);
          setScannerOpen(true);
          performLookup(decoded.data, true);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setScannerOpen(true);
    performLookup(codeInput, true);
  };

  const filteredRoster = roster.filter((entry) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      entry.fullName.toLowerCase().includes(q) ||
      entry.memberId.toLowerCase().includes(q) ||
      entry.registrationId.toLowerCase().includes(q) ||
      entry.email.toLowerCase().includes(q) ||
      entry.trackTitle.toLowerCase().includes(q)
    );
  });

  const checkedInCount = roster.filter((r) => Boolean(r.checkedInAt)).length;
  const profilePerson = lookup?.found
    ? {
        fullName: lookup.user?.fullName || lookup.registrations[0]?.fullName || "Participant",
        email: lookup.user?.email || lookup.registrations[0]?.email || "—",
        collegeName: lookup.user?.collegeName || lookup.registrations[0]?.collegeName || "—",
        department: lookup.user?.department || lookup.registrations[0]?.department || "—",
        yearOfStudy: lookup.user?.yearOfStudy || lookup.registrations[0]?.yearOfStudy || "—",
        studentId: lookup.user?.studentId || lookup.registrations[0]?.studentId || "—",
        mobileNumber: lookup.user?.mobileNumber || lookup.registrations[0]?.mobileNumber || "—",
      }
    : null;

  const primaryReg = lookup?.found ? lookup.registrations[0] : undefined;
  const participantCount = primaryReg
    ? primaryReg.participationType === "team"
      ? Math.max(2, primaryReg.teamSize || 2)
      : 1
    : 1;

  return (
    <>
      {/* Track Registration Summary KPIs */}
      <div
        className="admin-kpi-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "var(--blue)" }}>
          <span>Registrations</span>
          <strong>{stats.totalRegistrations}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "#c084fc" }}>
          <span>Total Participants</span>
          <strong>{stats.totalParticipants}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "var(--mint)" }}>
          <span>Checked In</span>
          <strong>{checkedInCount}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "#f59e0b" }}>
          <span>Pending Check-In</span>
          <strong>{Math.max(0, roster.length - checkedInCount)}</strong>
        </div>
      </div>

      {/* Scanner Launch Card */}
      <div className="admin-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap",
            marginBottom: "14px",
          }}
        >
          <div>
            <h2>{isChief ? "QR Attendance Scanner" : `${trackTitle} · QR Scanner`}</h2>
            <p className="admin-card-sub" style={{ marginBottom: 0 }}>
              Open the fullscreen scanner to scan Event QRs or Profile QRs, verify team vs individual count, Sparkverse ID, and check in participants.
            </p>
          </div>
          <button
            type="button"
            className="admin-btn-primary"
            onClick={openFullscreenScanner}
            style={{ padding: "12px 20px", fontSize: "0.94rem", fontWeight: 700 }}
          >
            <Maximize2 size={16} />
            <span>Scan QR (Full Screen)</span>
          </button>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "14px" }}>
          <label className="admin-btn-ghost">
            <Upload size={15} />
            <span>Scan QR Image</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleQrImageUpload}
              style={{ display: "none" }}
            />
          </label>

          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              fontSize: "0.84rem",
              color: "var(--muted)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={autoCheckIn}
              onChange={(e) => setAutoCheckIn(e.target.checked)}
            />
            <span>Auto-mark Present on scan</span>
          </label>
        </div>

        <form onSubmit={handleManualSubmit} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Enter SV27001, SV-2027-..., or scanned SVEVT:... code"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            style={{
              flex: "1 1 240px",
              borderRadius: "10px",
              border: "1px solid var(--line)",
              background: "var(--bg)",
              color: "var(--ink)",
              padding: "10px 12px",
              fontSize: "0.9rem",
            }}
          />
          <button type="submit" className="admin-btn-primary" disabled={loadingLookup}>
            <QrCode size={15} />
            <span>{loadingLookup ? "Checking..." : "Check Pass"}</span>
          </button>
        </form>
      </div>

      {/* Roster */}
      <div className="admin-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
            marginBottom: "16px",
          }}
        >
          <div>
            <h2>
              {isChief
                ? `All Track Participants (${checkedInCount}/${roster.length} Present)`
                : `${trackTitle} Participants (${checkedInCount}/${roster.length} Present)`}
            </h2>
            <p className="admin-card-sub" style={{ marginBottom: 0 }}>
              {isChief
                ? "Chief Admin view: all registered students and track participations across Sparkverse."
                : `Track Coordinator view: showing participants registered for ${trackTitle}.`}
            </p>
          </div>
          <div style={{ position: "relative", minWidth: "240px", flex: "0 1 300px" }}>
            <Search
              size={15}
              style={{ position: "absolute", left: "11px", top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}
            />
            <input
              type="text"
              placeholder="Search name, SV27..., or track..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: "100%",
                padding: "9px 12px 9px 34px",
                borderRadius: "10px",
                border: "1px solid var(--line)",
                background: "var(--bg)",
                color: "var(--ink)",
                fontSize: "0.88rem",
              }}
            />
          </div>
        </div>

        {filteredRoster.length === 0 ? (
          <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
            No participants match your search yet.
          </p>
        ) : (
          <div className="admin-coord-list">
            {filteredRoster.map((entry) => (
              <div key={entry.participantKey} className="admin-coord-item" style={{ flexWrap: "wrap" }}>
                <div className="admin-coord-info">
                  <strong>
                    {entry.fullName}{" "}
                    <span style={{ color: "var(--blue)", fontSize: "0.82rem", fontWeight: 600 }}>
                      {entry.memberId || entry.registrationId}
                    </span>
                  </strong>
                  <span>
                    {entry.trackTitle} · {entry.department || "—"} ({entry.yearOfStudy || "—"})
                  </span>
                  <span>
                    {entry.email} {entry.mobileNumber ? `· ${entry.mobileNumber}` : ""}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="admin-btn-ghost"
                    style={{ padding: "7px 11px", fontSize: "0.8rem" }}
                    onClick={() => {
                      const code = entry.registrationId || entry.participantKey;
                      setCodeInput(code);
                      setScannerOpen(true);
                      performLookup(code, true);
                    }}
                  >
                    View Details
                  </button>
                  {entry.checkedInAt ? (
                    <button
                      type="button"
                      className="admin-btn-ghost"
                      style={{
                        padding: "7px 11px",
                        fontSize: "0.8rem",
                        borderColor: "var(--mint)",
                        color: "var(--mint)",
                      }}
                      onClick={() => undoCheckIn(entry.participantKey, entry.fullName)}
                    >
                      <CheckCircle2 size={14} />
                      <span>Present</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="admin-btn-primary"
                      style={{ padding: "7px 11px", fontSize: "0.8rem" }}
                      onClick={() =>
                        markPresent({
                          participantKey: entry.participantKey,
                          memberId: entry.memberId,
                          registrationId: entry.registrationId,
                          fullName: entry.fullName,
                          trackId: isChief ? "general" : assignedTrackId,
                        })
                      }
                    >
                      <UserCheck size={14} />
                      <span>Mark Present</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* FULLSCREEN QR SCANNER & RESULT OVERLAY */}
      {scannerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen QR Scanner"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "#020617",
            color: "#f8fafc",
            display: "flex",
            flexDirection: "column",
            width: "100vw",
            height: "100dvh",
            overflow: "hidden",
          }}
        >
          {/* Top Fullscreen Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              padding: "14px 18px",
              background: "rgba(2, 6, 23, 0.92)",
              borderBottom: "1px solid rgba(255,255,255,0.12)",
              zIndex: 2,
              flexShrink: 0,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#38bdf8" }}>
                {trackTitle}
              </div>
              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "#ffffff" }}>
                {stats.totalRegistrations} Registrations · {checkedInCount}/{roster.length} Present
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "rgba(255,255,255,0.08)",
                  color: "#ffffff",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <Upload size={14} />
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  style={{ display: "none" }}
                />
              </label>

              <button
                type="button"
                onClick={closeFullscreenScanner}
                aria-label="Close fullscreen scanner"
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "999px",
                  border: "1px solid rgba(255,255,255,0.26)",
                  background: "rgba(239, 68, 68, 0.22)",
                  color: "#ffffff",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <X size={22} />
              </button>
            </div>
          </div>

          {/* Main Fullscreen Stage */}
          <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {/* Live Camera Video */}
            <video
              ref={videoRef}
              muted
              playsInline
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: cameraActive && !lookup && !scanError ? 1 : 0.22,
                transition: "opacity 0.2s ease",
              }}
            />
            <canvas ref={canvasRef} style={{ display: "none" }} />

            {/* Scanning Reticle when live scanning */}
            {!lookup && !scanError && !loadingLookup && (
              <div
                style={{
                  position: "relative",
                  zIndex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "18px",
                  padding: "20px",
                  textAlign: "center",
                }}
              >
                {cameraActive ? (
                  <>
                    <div
                      style={{
                        width: "min(72vw, 290px)",
                        height: "min(72vw, 290px)",
                        borderRadius: "24px",
                        border: "3px solid #38bdf8",
                        boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.45), 0 0 28px rgba(56, 189, 248, 0.45)",
                      }}
                    />
                    <div style={{ padding: "8px 16px", borderRadius: "999px", background: "rgba(2, 6, 23, 0.8)", fontSize: "0.86rem", fontWeight: 600 }}>
                      Point camera at the participant&apos;s Event QR or Profile QR
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      maxWidth: "400px",
                      padding: "24px",
                      borderRadius: "18px",
                      background: "rgba(15, 23, 42, 0.94)",
                      border: "1px solid rgba(255,255,255,0.14)",
                    }}
                  >
                    <Camera size={32} style={{ color: "#38bdf8", marginBottom: "10px" }} />
                    <h3 style={{ margin: "0 0 8px", color: "#ffffff" }}>Camera Ready</h3>
                    <p style={{ margin: "0 0 16px", color: "#cbd5e1", fontSize: "0.88rem" }}>
                      {cameraError || "Tap below to start the camera or upload a QR image."}
                    </p>
                    <button type="button" className="admin-btn-primary" onClick={startCamera}>
                      <Camera size={15} />
                      <span>Start Camera</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Loading State */}
            {loadingLookup && (
              <div
                style={{
                  position: "relative",
                  zIndex: 2,
                  padding: "24px 32px",
                  borderRadius: "16px",
                  background: "rgba(15, 23, 42, 0.95)",
                  border: "1px solid rgba(56,189,248,0.4)",
                  textAlign: "center",
                  fontWeight: 700,
                }}
              >
                Verifying QR Pass...
              </div>
            )}

            {/* Error / Wrong Track State */}
            {scanError && !loadingLookup && (
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: "min(92vw, 460px)",
                  padding: "26px 22px",
                  borderRadius: "20px",
                  background: "#0f172a",
                  border: "1px solid rgba(251, 113, 133, 0.55)",
                  textAlign: "center",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.65)",
                }}
              >
                <AlertTriangle size={38} style={{ color: "#fb7185", marginBottom: "10px" }} />
                <h3 style={{ margin: "0 0 8px", fontSize: "1.3rem", color: "#ffffff" }}>
                  Cannot Check In
                </h3>
                <p style={{ margin: "0 0 20px", color: "#cbd5e1", fontSize: "0.94rem", lineHeight: 1.5 }}>
                  {scanError}
                </p>
                <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
                  <button type="button" className="admin-btn-primary" onClick={handleRescan}>
                    <RefreshCw size={15} />
                    <span>Scan Another QR</span>
                  </button>
                  <button type="button" className="admin-btn-ghost" onClick={closeFullscreenScanner} style={{ color: "#fff", borderColor: "rgba(255,255,255,0.25)", background: "rgba(255,255,255,0.08)" }}>
                    <X size={15} />
                    <span>Close</span>
                  </button>
                </div>
              </div>
            )}

            {/* FULLSCREEN VERIFIED PARTICIPANT DETAILS */}
            {lookup?.found && profilePerson && !loadingLookup && (
              <div
                style={{
                  position: "relative",
                  zIndex: 3,
                  width: "min(94vw, 540px)",
                  maxHeight: "calc(100dvh - 104px)",
                  overflowY: "auto",
                  padding: "24px 20px",
                  borderRadius: "20px",
                  background: "#0f172a",
                  border: "1px solid rgba(56, 189, 248, 0.45)",
                  boxShadow: "0 24px 72px rgba(0, 0, 0, 0.72)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "14px" }}>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#38bdf8", marginBottom: "4px" }}>
                      {lookup.isEventQr ? "VERIFIED EVENT PASS" : "VERIFIED PROFILE PASS"}
                    </div>
                    <h2 style={{ margin: 0, fontSize: "1.55rem", fontWeight: 800, color: "#ffffff" }}>
                      {profilePerson.fullName}
                    </h2>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                      {lookup.memberId && (
                        <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 700, background: "rgba(0,157,255,0.2)", color: "#7dd3fc" }}>
                          Spark ID: {lookup.memberId}
                        </span>
                      )}
                      {lookup.registrationId && (
                        <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.76rem", fontWeight: 700, background: "rgba(192,132,252,0.2)", color: "#d8b4fe" }}>
                          {lookup.registrationId}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRescan}
                    aria-label="Close participant details and rescan"
                    style={{
                      width: "36px",
                      height: "36px",
                      borderRadius: "999px",
                      border: "1px solid rgba(255,255,255,0.22)",
                      background: "rgba(255,255,255,0.08)",
                      color: "#fff",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Group / Individual + Exact Participant Count */}
                {primaryReg && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "14px",
                      borderRadius: "14px",
                      background: "rgba(56, 189, 248, 0.12)",
                      border: "1px solid rgba(56, 189, 248, 0.3)",
                      marginBottom: "16px",
                    }}
                  >
                    {participantCount > 1 ? (
                      <Users size={24} style={{ color: "#38bdf8", flexShrink: 0 }} />
                    ) : (
                      <UserRound size={24} style={{ color: "#38bdf8", flexShrink: 0 }} />
                    )}
                    <div>
                      <div style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#93c5fd" }}>
                        {primaryReg.trackTitle}
                      </div>
                      <strong style={{ fontSize: "1.05rem", color: "#ffffff" }}>
                        {participantCount > 1
                          ? `Team · ${participantCount} Participants${primaryReg.teamName ? ` (${primaryReg.teamName})` : ""}`
                          : "Individual · 1 Participant"}
                      </strong>
                      {primaryReg.teamMembers && (
                        <div style={{ fontSize: "0.84rem", color: "#cbd5e1", marginTop: "3px" }}>
                          Members: {primaryReg.teamMembers}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "12px",
                    fontSize: "0.88rem",
                    marginBottom: "16px",
                    color: "#f8fafc",
                  }}
                >
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Mobile</div>
                    <div>{profilePerson.mobileNumber}</div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Email</div>
                    <div style={{ wordBreak: "break-word" }}>{profilePerson.email}</div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Dept &amp; Year</div>
                    <div>{profilePerson.department} · {profilePerson.yearOfStudy}</div>
                  </div>
                  <div>
                    <div style={{ color: "#94a3b8", fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase" }}>Roll No.</div>
                    <div>{profilePerson.studentId}</div>
                  </div>
                </div>

                {lookup.registrations.length > 1 && (
                  <div style={{ marginBottom: "16px" }}>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", color: "#94a3b8", marginBottom: "6px" }}>
                      All Registered Tracks ({lookup.registrations.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {lookup.registrations.map((reg) => (
                        <div
                          key={reg.registrationId}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "10px",
                            background: "rgba(255,255,255,0.05)",
                            fontSize: "0.82rem",
                            color: "#e2e8f0",
                          }}
                        >
                          <strong>{reg.trackTitle}</strong> · {reg.registrationId} ·{" "}
                          {reg.participationType === "team"
                            ? `Team (${reg.teamSize}${reg.teamName ? ` · ${reg.teamName}` : ""})`
                            : "Individual (1)"}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {lookup.attendance ? (
                    <button
                      type="button"
                      className="admin-btn-danger"
                      style={{ width: "100%", justifyContent: "center", padding: "12px" }}
                      onClick={() => undoCheckIn(lookup.participantKey, profilePerson.fullName)}
                    >
                      <XCircle size={17} />
                      <span>Already Checked In — Undo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="admin-btn-primary"
                      style={{ width: "100%", justifyContent: "center", padding: "13px", fontSize: "0.96rem", fontWeight: 700 }}
                      onClick={() =>
                        markPresent({
                          participantKey: lookup.participantKey,
                          memberId: lookup.memberId,
                          registrationId: lookup.registrationId,
                          fullName: profilePerson.fullName,
                          trackId: primaryReg?.trackId || (isChief ? "general" : assignedTrackId),
                        })
                      }
                    >
                      <UserCheck size={18} />
                      <span>Mark Present ({participantCount} {participantCount === 1 ? "Participant" : "Participants"})</span>
                    </button>
                  )}

                  <div style={{ display: "flex", gap: "10px" }}>
                    <button
                      type="button"
                      onClick={handleRescan}
                      style={{
                        flex: 1,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "7px",
                        padding: "11px 14px",
                        borderRadius: "10px",
                        border: "1px solid rgba(56,189,248,0.45)",
                        background: "rgba(56,189,248,0.14)",
                        color: "#7dd3fc",
                        fontWeight: 700,
                        fontSize: "0.88rem",
                        cursor: "pointer",
                      }}
                    >
                      <RefreshCw size={15} />
                      <span>Scan Another QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={closeFullscreenScanner}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "7px",
                        padding: "11px 16px",
                        borderRadius: "10px",
                        border: "1px solid rgba(255,255,255,0.22)",
                        background: "rgba(255,255,255,0.08)",
                        color: "#ffffff",
                        fontWeight: 600,
                        fontSize: "0.88rem",
                        cursor: "pointer",
                      }}
                    >
                      <X size={15} />
                      <span>Close</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
