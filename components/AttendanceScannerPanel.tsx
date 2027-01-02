"use client";

import jsQR from "jsqr";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Keyboard,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  UserCheck,
  UserRound,
  Users,
  X,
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

type NativeBarcodeDetector = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

export default function AttendanceScannerPanel({
  assignedTrackId = "all",
  onStatus,
}: AttendanceScannerPanelProps) {
  const isChief = !assignedTrackId || assignedTrackId === "all";
  const trackTitle = isChief
    ? "All Tracks"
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
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualSheetOpen, setManualSheetOpen] = useState(false);
  const [autoCheckIn, setAutoCheckIn] = useState(false);
  const [scanFlash, setScanFlash] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const scanningPausedRef = useRef<boolean>(false);
  const detectorRef = useRef<NativeBarcodeDetector | null>(null);
  const frameCounterRef = useRef<number>(0);

  // Initialize hardware-accelerated BarcodeDetector when supported (Chrome/Edge/Android)
  useEffect(() => {
    try {
      const BD = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => NativeBarcodeDetector;
      }).BarcodeDetector;
      if (BD) {
        detectorRef.current = new BD({ formats: ["qr_code"] });
      }
    } catch {
      detectorRef.current = null;
    }
  }, []);

  const fetchRoster = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/attendance", {
        credentials: "same-origin",
        cache: "no-store",
      });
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
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraActive(false);
  }, []);

  const closeFullscreenScanner = useCallback(() => {
    stopCamera();
    scanningPausedRef.current = false;
    setScannerOpen(false);
    setCameraError(null);
    setScanError(null);
    setManualSheetOpen(false);
    setScanFlash(false);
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
      setBusyAction(true);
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
        try {
          navigator.vibrate?.([35, 30, 35]);
        } catch {}
        if (!silent) onStatus(`Marked ${payload.fullName} as Present.`);
      } catch {
        onStatus("Network error while marking attendance.", true);
      } finally {
        setBusyAction(false);
      }
    },
    [onStatus],
  );

  const undoCheckIn = async (participantKey: string, fullName: string) => {
    setBusyAction(true);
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
    } finally {
      setBusyAction(false);
    }
  };

  const triggerScanFeedback = () => {
    setScanFlash(true);
    window.setTimeout(() => setScanFlash(false), 180);
    try {
      navigator.vibrate?.(45);
    } catch {}
  };

  const performLookup = useCallback(
    async (rawCode: string, fromScanner = false) => {
      const clean = rawCode.trim();
      if (!clean) return;
      if (fromScanner) {
        scanningPausedRef.current = true;
        triggerScanFeedback();
      }
      setManualSheetOpen(false);
      setLoadingLookup(true);
      setScanError(null);
      try {
        const res = await fetch(`/api/admin/attendance?code=${encodeURIComponent(clean)}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = (await res.json()) as {
          result?: ParticipantLookupResult | null;
          error?: string;
        };
        if (!res.ok || !data.result) {
          const errMsg = data.error || "Invalid QR pass.";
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
        const msg = "Network error while verifying QR. Please try again.";
        setScanError(msg);
        onStatus(msg, true);
      } finally {
        setLoadingLookup(false);
      }
    },
    [assignedTrackId, autoCheckIn, markPresent, onStatus],
  );

  // Fast, low-CPU QR decode loop:
  // 1. Hardware BarcodeDetector when available (~3–8ms per frame)
  // 2. Otherwise cropped center-square ROI downscaled to max 384px with jsQR (~10–25ms)
  const scheduleNextScan = useCallback(() => {
    if (!streamRef.current) return;
    scanTimerRef.current = window.setTimeout(async () => {
      const video = videoRef.current;
      if (
        !scanningPausedRef.current &&
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        try {
          if (detectorRef.current) {
            const found = await detectorRef.current.detect(video);
            const raw = found?.[0]?.rawValue?.trim();
            if (raw && !scanningPausedRef.current) {
              setCodeInput(raw);
              performLookup(raw, true);
              scheduleNextScan();
              return;
            }
          } else {
            const canvas = canvasRef.current;
            if (canvas) {
              const vw = video.videoWidth;
              const vh = video.videoHeight;
              // Crop center 72% square (where the PhonePe-style viewfinder sits)
              const cropSize = Math.floor(Math.min(vw, vh) * 0.72);
              const sx = Math.floor((vw - cropSize) / 2);
              const sy = Math.floor((vh - cropSize) / 2);
              const targetSize = Math.min(384, cropSize);
              if (canvas.width !== targetSize || canvas.height !== targetSize) {
                canvas.width = targetSize;
                canvas.height = targetSize;
              }
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, targetSize, targetSize);
                const imgData = ctx.getImageData(0, 0, targetSize, targetSize);
                frameCounterRef.current += 1;
                // Only attempt inversion occasionally (every 8th frame) to cut CPU time in half
                const tryInvert = frameCounterRef.current % 8 === 0;
                const decoded = jsQR(imgData.data, targetSize, targetSize, {
                  inversionAttempts: tryInvert ? "attemptBoth" : "dontInvert",
                });
                if (decoded?.data && !scanningPausedRef.current) {
                  setCodeInput(decoded.data);
                  performLookup(decoded.data, true);
                  scheduleNextScan();
                  return;
                }
              }
            }
          }
        } catch {
          // If BarcodeDetector fails on a device, transparently fall back to jsQR
          detectorRef.current = null;
        }
      }
      scheduleNextScan();
    }, detectorRef.current ? 75 : 95);
  }, [performLookup]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera not supported on this browser. Tap Gallery or Manual ID below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      if (track) {
        const caps = track.getCapabilities?.() as
          | (MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] })
          | undefined;
        if (caps?.torch) {
          setTorchSupported(true);
        }
        if (caps?.focusMode?.includes("continuous")) {
          track
            .applyConstraints({
              advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
            })
            .catch(() => {});
        }
      }

      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
      scheduleNextScan();
    } catch {
      setCameraError("Camera permission blocked or unavailable. Tap Gallery to scan a QR image.");
      stopCamera();
    }
  }, [scheduleNextScan, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const openFullscreenScanner = () => {
    setLookup(null);
    setScanError(null);
    setCameraError(null);
    setManualSheetOpen(false);
    scanningPausedRef.current = false;
    setScannerOpen(true);
    void startCamera();
  };

  const handleRescan = () => {
    setLookup(null);
    setScanError(null);
    setManualSheetOpen(false);
    scanningPausedRef.current = false;
    if (!cameraActive && scannerOpen) {
      void startCamera();
    }
  };

  const handleQrImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const decodeImageFile = async (): Promise<string | null> => {
      if (detectorRef.current && "createImageBitmap" in window) {
        try {
          const bmp = await createImageBitmap(file);
          const res = await detectorRef.current.detect(bmp);
          bmp.close?.();
          if (res?.[0]?.rawValue) return res[0].rawValue.trim();
        } catch {
          // fall through to jsQR
        }
      }
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxDim = 900;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (!ctx) return resolve(null);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
              inversionAttempts: "attemptBoth",
            });
            resolve(decoded?.data ? decoded.data.trim() : null);
          };
          img.onerror = () => resolve(null);
          img.src = String(reader.result);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
    };

    const decoded = await decodeImageFile();
    if (!decoded) {
      const msg = "No valid QR code found in that image.";
      setScanError(msg);
      onStatus(msg, true);
      return;
    }
    setCodeInput(decoded);
    setScannerOpen(true);
    void performLookup(decoded, true);
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setScannerOpen(true);
    void performLookup(codeInput, true);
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
      <style>{`
        @keyframes sv-scan-sweep {
          0% { transform: translateY(0); opacity: 0.25; }
          15% { opacity: 1; }
          85% { opacity: 1; }
          100% { transform: translateY(236px); opacity: 0.25; }
        }
        @keyframes sv-sheet-up {
          from { transform: translateY(28px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sv-scan-line { animation: none !important; top: 50% !important; }
        }
      `}</style>

      {/* Clean Track KPI Counters */}
      <div
        className="admin-kpi-grid"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "12px",
          marginBottom: "18px",
        }}
      >
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "var(--blue)" }}>
          <span>Registrations</span>
          <strong>{stats.totalRegistrations}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "#8b5cf6" }}>
          <span>Total Participants</span>
          <strong>{stats.totalParticipants}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "#10b981" }}>
          <span>Checked In</span>
          <strong>{checkedInCount}</strong>
        </div>
        <div className="admin-kpi-card" style={{ ["--kpi-accent" as string]: "#f59e0b" }}>
          <span>Pending</span>
          <strong>{Math.max(0, roster.length - checkedInCount)}</strong>
        </div>
      </div>

      {/* Scanner Launcher Card */}
      <div className="admin-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px",
            flexWrap: "wrap",
            marginBottom: "16px",
          }}
        >
          <div>
            <h2>{isChief ? "QR Attendance Scanner" : `${trackTitle} · Check-In`}</h2>
            <p className="admin-card-sub" style={{ marginBottom: 0 }}>
              Instant fullscreen scanner for Event QRs and Profile QRs. Verify team count, Sparkverse ID, and check in attendees.
            </p>
          </div>
          <button
            type="button"
            onClick={openFullscreenScanner}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "9px",
              padding: "13px 22px",
              borderRadius: "999px",
              border: "none",
              background: "#0284c7",
              color: "#ffffff",
              fontSize: "0.95rem",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(2, 132, 199, 0.35)",
            }}
          >
            <ScanLine size={18} />
            <span>Scan QR</span>
          </button>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "14px" }}>
          <label className="admin-btn-ghost" style={{ borderRadius: "999px" }}>
            <ImageIcon size={15} />
            <span>Upload QR Image</span>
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
            placeholder="Enter SV27001, SV-2027-..., or scanned SVEVT code"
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
            <span>{loadingLookup ? "Checking..." : "Lookup"}</span>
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
              Tap any participant to inspect details or mark attendance.
            </p>
          </div>
          <div style={{ position: "relative", minWidth: "240px", flex: "0 1 300px" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: "11px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--muted)",
              }}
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
                      void performLookup(code, false);
                    }}
                  >
                    View
                  </button>
                  {entry.checkedInAt ? (
                    <button
                      type="button"
                      className="admin-btn-ghost"
                      style={{
                        padding: "7px 11px",
                        fontSize: "0.8rem",
                        borderColor: "#10b981",
                        color: "#10b981",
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

      {/* ================================================================
          PHONEPE / GOOGLE LENS STYLE FULLSCREEN SCANNER
          ================================================================ */}
      {scannerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="QR Code Scanner"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "#000000",
            width: "100vw",
            height: "100dvh",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          }}
        >
          {/* Full-bleed live crisp camera feed */}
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
              background: "#000000",
            }}
          />
          <canvas ref={canvasRef} style={{ display: "none" }} />

          {/* Subtle shutter flash on instant lock */}
          {scanFlash && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "rgba(255,255,255,0.28)",
                pointerEvents: "none",
                zIndex: 6,
              }}
            />
          )}

          {/* Top Floating Controls — Clean PhonePe Style */}
          <div
            style={{
              position: "relative",
              zIndex: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "max(16px, env(safe-area-inset-top)) 16px 12px",
              gap: "12px",
            }}
          >
            <button
              type="button"
              onClick={closeFullscreenScanner}
              aria-label="Close scanner"
              style={{
                width: "42px",
                height: "42px",
                borderRadius: "999px",
                border: "none",
                background: "rgba(15, 23, 42, 0.68)",
                color: "#ffffff",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
                backdropFilter: "blur(8px)",
              }}
            >
              <X size={22} />
            </button>

            <div
              style={{
                padding: "7px 14px",
                borderRadius: "999px",
                background: "rgba(15, 23, 42, 0.68)",
                color: "#ffffff",
                fontSize: "0.82rem",
                fontWeight: 600,
                backdropFilter: "blur(8px)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: "60vw",
              }}
            >
              {trackTitle} · {checkedInCount}/{roster.length}
            </div>

            {torchSupported ? (
              <button
                type="button"
                onClick={toggleTorch}
                aria-label={torchOn ? "Turn flashlight off" : "Turn flashlight on"}
                style={{
                  width: "42px",
                  height: "42px",
                  borderRadius: "999px",
                  border: "none",
                  background: torchOn ? "#facc15" : "rgba(15, 23, 42, 0.68)",
                  color: torchOn ? "#0f172a" : "#ffffff",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  backdropFilter: "blur(8px)",
                }}
              >
                {torchOn ? <FlashlightOff size={20} /> : <Flashlight size={20} />}
              </button>
            ) : (
              <div style={{ width: "42px", height: "42px" }} />
            )}
          </div>

          {/* Center Viewfinder (4 clean L-brackets + smooth sweep line) */}
          <div
            style={{
              position: "relative",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 5,
              paddingBottom: "36px",
            }}
          >
            {cameraActive && !lookup && !scanError && !loadingLookup && (
              <>
                <div
                  style={{
                    position: "relative",
                    width: "260px",
                    height: "260px",
                    borderRadius: "24px",
                    boxShadow: "0 0 0 200vmax rgba(0, 0, 0, 0.52)",
                    pointerEvents: "none",
                  }}
                >
                  {/* Top-Left bracket */}
                  <span
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "42px",
                      height: "42px",
                      borderTop: "4px solid #ffffff",
                      borderLeft: "4px solid #ffffff",
                      borderTopLeftRadius: "24px",
                    }}
                  />
                  {/* Top-Right bracket */}
                  <span
                    style={{
                      position: "absolute",
                      top: 0,
                      right: 0,
                      width: "42px",
                      height: "42px",
                      borderTop: "4px solid #ffffff",
                      borderRight: "4px solid #ffffff",
                      borderTopRightRadius: "24px",
                    }}
                  />
                  {/* Bottom-Left bracket */}
                  <span
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: 0,
                      width: "42px",
                      height: "42px",
                      borderBottom: "4px solid #ffffff",
                      borderLeft: "4px solid #ffffff",
                      borderBottomLeftRadius: "24px",
                    }}
                  />
                  {/* Bottom-Right bracket */}
                  <span
                    style={{
                      position: "absolute",
                      bottom: 0,
                      right: 0,
                      width: "42px",
                      height: "42px",
                      borderBottom: "4px solid #ffffff",
                      borderRight: "4px solid #ffffff",
                      borderBottomRightRadius: "24px",
                    }}
                  />
                  {/* Single thin calm scanning line */}
                  <div
                    className="sv-scan-line"
                    style={{
                      position: "absolute",
                      left: "18px",
                      right: "18px",
                      top: "12px",
                      height: "2px",
                      borderRadius: "999px",
                      background: "linear-gradient(90deg, transparent, #38bdf8, #ffffff, #38bdf8, transparent)",
                      animation: "sv-scan-sweep 2.2s ease-in-out infinite alternate",
                    }}
                  />
                </div>

                <div
                  style={{
                    marginTop: "22px",
                    color: "#f8fafc",
                    fontSize: "0.9rem",
                    fontWeight: 500,
                    letterSpacing: "0.01em",
                    textShadow: "0 1px 6px rgba(0,0,0,0.7)",
                  }}
                >
                  Align any Sparkverse QR inside the frame
                </div>
              </>
            )}

            {/* Camera unavailable fallback */}
            {!cameraActive && !lookup && !scanError && !loadingLookup && (
              <div
                style={{
                  width: "min(88vw, 340px)",
                  padding: "24px",
                  borderRadius: "20px",
                  background: "#ffffff",
                  color: "#0f172a",
                  textAlign: "center",
                }}
              >
                <QrCode size={32} style={{ color: "#0284c7", marginBottom: "10px" }} />
                <h3 style={{ margin: "0 0 6px", fontSize: "1.1rem", fontWeight: 700 }}>
                  {cameraError ? "Camera Unavailable" : "Opening Camera..."}
                </h3>
                <p style={{ margin: "0 0 16px", fontSize: "0.86rem", color: "#475569", lineHeight: 1.45 }}>
                  {cameraError || "Allow camera permission to scan instantly."}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  style={{
                    width: "100%",
                    padding: "11px 16px",
                    borderRadius: "12px",
                    border: "none",
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    cursor: "pointer",
                  }}
                >
                  Retry Camera
                </button>
              </div>
            )}

            {/* Minimal clean spinner chip while verifying */}
            {loadingLookup && (
              <div
                style={{
                  padding: "14px 22px",
                  borderRadius: "999px",
                  background: "#ffffff",
                  color: "#0f172a",
                  fontSize: "0.9rem",
                  fontWeight: 700,
                  boxShadow: "0 12px 32px rgba(0,0,0,0.4)",
                }}
              >
                Verifying pass...
              </div>
            )}
          </div>

          {/* Bottom Floating Dock — PhonePe Style (Gallery + Manual ID) */}
          {!lookup && !scanError && !manualSheetOpen && (
            <div
              style={{
                position: "relative",
                zIndex: 10,
                display: "flex",
                justifyContent: "center",
                gap: "12px",
                padding: "12px 16px max(24px, env(safe-area-inset-bottom))",
              }}
            >
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "12px 20px",
                  borderRadius: "999px",
                  background: "rgba(255, 255, 255, 0.94)",
                  color: "#0f172a",
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
                }}
              >
                <ImageIcon size={17} />
                <span>Gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  style={{ display: "none" }}
                />
              </label>

              <button
                type="button"
                onClick={() => setManualSheetOpen(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "12px 20px",
                  borderRadius: "999px",
                  border: "1px solid rgba(255,255,255,0.28)",
                  background: "rgba(15, 23, 42, 0.78)",
                  color: "#ffffff",
                  fontSize: "0.88rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  backdropFilter: "blur(8px)",
                }}
              >
                <Keyboard size={17} />
                <span>Enter ID</span>
              </button>
            </div>
          )}

          {/* Slide-up Manual ID Sheet */}
          {manualSheetOpen && !lookup && !scanError && (
            <form
              onSubmit={handleManualSubmit}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 20,
                background: "#ffffff",
                color: "#0f172a",
                borderRadius: "24px 24px 0 0",
                padding: "20px 20px max(24px, env(safe-area-inset-bottom))",
                animation: "sv-sheet-up 0.2s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <strong style={{ fontSize: "1.02rem" }}>Enter Sparkverse ID or Task ID</strong>
                <button
                  type="button"
                  onClick={() => setManualSheetOpen(false)}
                  aria-label="Close manual entry"
                  style={{ border: "none", background: "#f1f5f9", color: "#334155", width: "32px", height: "32px", borderRadius: "999px", display: "grid", placeItems: "center", cursor: "pointer" }}
                >
                  <X size={18} />
                </button>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. SV27001 or SV-2027-..."
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontSize: "0.95rem",
                    outline: "none",
                  }}
                />
                <button
                  type="submit"
                  style={{
                    padding: "12px 18px",
                    borderRadius: "12px",
                    border: "none",
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                  }}
                >
                  Check
                </button>
              </div>
            </form>
          )}

          {/* Clean Crisp Error Bottom Sheet (Wrong Track / Not Found) */}
          {scanError && !loadingLookup && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 20,
                background: "#ffffff",
                color: "#0f172a",
                borderRadius: "24px 24px 0 0",
                padding: "24px 20px max(26px, env(safe-area-inset-bottom))",
                textAlign: "center",
                boxShadow: "0 -12px 40px rgba(0,0,0,0.45)",
                animation: "sv-sheet-up 0.2s ease",
              }}
            >
              <div
                style={{
                  width: "48px",
                  height: "48px",
                  borderRadius: "999px",
                  background: "#fee2e2",
                  color: "#dc2626",
                  display: "grid",
                  placeItems: "center",
                  margin: "0 auto 12px",
                }}
              >
                <AlertCircle size={26} />
              </div>
              <h3 style={{ margin: "0 0 6px", fontSize: "1.18rem", fontWeight: 800 }}>
                Cannot Check In
              </h3>
              <p style={{ margin: "0 0 20px", fontSize: "0.92rem", color: "#475569", lineHeight: 1.45 }}>
                {scanError}
              </p>
              <div style={{ display: "flex", gap: "10px", maxWidth: "440px", margin: "0 auto" }}>
                <button
                  type="button"
                  onClick={handleRescan}
                  style={{
                    flex: 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "7px",
                    padding: "13px 16px",
                    borderRadius: "12px",
                    border: "none",
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                  }}
                >
                  <RefreshCw size={16} />
                  <span>Scan Next QR</span>
                </button>
                <button
                  type="button"
                  onClick={closeFullscreenScanner}
                  style={{
                    padding: "13px 18px",
                    borderRadius: "12px",
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontWeight: 600,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Clean PhonePe-Receipt Style Verified Participant Sheet */}
          {lookup?.found && profilePerson && !loadingLookup && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 20,
                maxHeight: "86dvh",
                overflowY: "auto",
                background: "#ffffff",
                color: "#0f172a",
                borderRadius: "24px 24px 0 0",
                padding: "16px 20px max(26px, env(safe-area-inset-bottom))",
                boxShadow: "0 -14px 48px rgba(0,0,0,0.45)",
                animation: "sv-sheet-up 0.22s ease",
              }}
            >
              <div style={{ maxWidth: "520px", margin: "0 auto" }}>
                {/* Subtle drag handle */}
                <div style={{ width: "38px", height: "4px", borderRadius: "999px", background: "#cbd5e1", margin: "0 auto 14px" }} />

                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "14px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                    <div
                      style={{
                        width: "46px",
                        height: "46px",
                        borderRadius: "999px",
                        background: lookup.attendance ? "#dcfce7" : "#e0f2fe",
                        color: lookup.attendance ? "#15803d" : "#0284c7",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      <CheckCircle2 size={24} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: lookup.attendance ? "#15803d" : "#0284c7" }}>
                        {lookup.attendance ? "Checked In" : lookup.isEventQr ? "Verified Event Pass" : "Verified Profile"}
                      </div>
                      <h2 style={{ margin: "1px 0 0", fontSize: "1.32rem", fontWeight: 800, color: "#0f172a", lineHeight: 1.2 }}>
                        {profilePerson.fullName}
                      </h2>
                      <div style={{ fontSize: "0.82rem", color: "#475569", marginTop: "2px", fontWeight: 600 }}>
                        {[lookup.memberId, lookup.registrationId].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleRescan}
                    aria-label="Dismiss and scan another"
                    style={{
                      width: "34px",
                      height: "34px",
                      borderRadius: "999px",
                      border: "none",
                      background: "#f1f5f9",
                      color: "#334155",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Clear Team / Individual Count Summary */}
                {primaryReg && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                      padding: "13px 14px",
                      borderRadius: "14px",
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      marginBottom: "14px",
                    }}
                  >
                    <div
                      style={{
                        width: "38px",
                        height: "38px",
                        borderRadius: "10px",
                        background: "#e0f2fe",
                        color: "#0284c7",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      {participantCount > 1 ? <Users size={20} /> : <UserRound size={20} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "#0284c7", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                        {primaryReg.trackTitle}
                      </div>
                      <strong style={{ fontSize: "1rem", color: "#0f172a" }}>
                        {participantCount > 1
                          ? `Team · ${participantCount} Participants${primaryReg.teamName ? ` (${primaryReg.teamName})` : ""}`
                          : "Individual · 1 Participant"}
                      </strong>
                      {primaryReg.teamMembers && (
                        <div style={{ fontSize: "0.82rem", color: "#475569", marginTop: "2px" }}>
                          Members: {primaryReg.teamMembers}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Crisp Info Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                    gap: "10px 14px",
                    fontSize: "0.86rem",
                    paddingBottom: "16px",
                    marginBottom: "16px",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Mobile</div>
                    <div style={{ fontWeight: 600, color: "#0f172a" }}>{profilePerson.mobileNumber}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Roll No.</div>
                    <div style={{ fontWeight: 600, color: "#0f172a" }}>{profilePerson.studentId}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Department</div>
                    <div style={{ fontWeight: 600, color: "#0f172a" }}>{profilePerson.department} · {profilePerson.yearOfStudy}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Email</div>
                    <div style={{ fontWeight: 600, color: "#0f172a", wordBreak: "break-word" }}>{profilePerson.email}</div>
                  </div>
                </div>

                {/* Primary Check-In Action */}
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {lookup.attendance ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => undoCheckIn(lookup.participantKey, profilePerson.fullName)}
                      style={{
                        width: "100%",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        padding: "13px",
                        borderRadius: "12px",
                        border: "1px solid #fecaca",
                        background: "#fef2f2",
                        color: "#b91c1c",
                        fontWeight: 700,
                        fontSize: "0.94rem",
                        cursor: "pointer",
                      }}
                    >
                      <CheckCircle2 size={18} />
                      <span>Present — Tap to Undo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        markPresent({
                          participantKey: lookup.participantKey,
                          memberId: lookup.memberId,
                          registrationId: lookup.registrationId,
                          fullName: profilePerson.fullName,
                          trackId: primaryReg?.trackId || (isChief ? "general" : assignedTrackId),
                        })
                      }
                      style={{
                        width: "100%",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "8px",
                        padding: "14px",
                        borderRadius: "12px",
                        border: "none",
                        background: "#16a34a",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.96rem",
                        cursor: "pointer",
                      }}
                    >
                      <UserCheck size={18} />
                      <span>
                        {busyAction
                          ? "Saving..."
                          : `Mark Present (${participantCount} ${participantCount === 1 ? "Participant" : "Participants"})`}
                      </span>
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
                        padding: "12px 14px",
                        borderRadius: "12px",
                        border: "none",
                        background: "#0284c7",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.9rem",
                        cursor: "pointer",
                      }}
                    >
                      <RefreshCw size={15} />
                      <span>Scan Next QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={closeFullscreenScanner}
                      style={{
                        padding: "12px 18px",
                        borderRadius: "12px",
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        color: "#0f172a",
                        fontWeight: 600,
                        fontSize: "0.9rem",
                        cursor: "pointer",
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
