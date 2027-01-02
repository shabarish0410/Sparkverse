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
          MINIMAL NATIVE QR SCANNER (MATCHING REFERENCE) + FULLSCREEN RESULT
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
            background: lookup?.found || scanError ? "#0b1220" : "#000000",
            width: "100vw",
            height: "100dvh",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            fontFamily:
              "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          }}
        >
          {/* Full-bleed crisp live camera feed (hidden when showing fullscreen details) */}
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
              visibility: lookup?.found || scanError ? "hidden" : "visible",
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
                zIndex: 12,
              }}
            />
          )}

          {/* LIVE SCANNER VIEW — EXACT CLEAN LAYOUT (TOP X, "Find a QR code", 4 WHITE CORNERS, BOTTOM TORCH + GALLERY CIRCLES) */}
          {!lookup?.found && !scanError && (
            <>
              {/* Minimal top-left Close button */}
              <div
                style={{
                  position: "relative",
                  zIndex: 10,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "max(16px, env(safe-area-inset-top)) 16px 0",
                }}
              >
                <button
                  type="button"
                  onClick={closeFullscreenScanner}
                  aria-label="Close scanner"
                  style={{
                    width: "44px",
                    height: "44px",
                    borderRadius: "999px",
                    border: "none",
                    background: "rgba(0, 0, 0, 0.36)",
                    color: "#ffffff",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  <X size={22} />
                </button>
                <button
                  type="button"
                  onClick={() => setManualSheetOpen(true)}
                  aria-label="Enter ID manually"
                  style={{
                    width: "44px",
                    height: "44px",
                    borderRadius: "999px",
                    border: "none",
                    background: "rgba(0, 0, 0, 0.36)",
                    color: "#ffffff",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  <Keyboard size={20} />
                </button>
              </div>

              {/* Center: "Find a QR code" + 4 clean white L-corner brackets */}
              <div
                style={{
                  position: "relative",
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 5,
                  gap: "56px",
                }}
              >
                <div
                  style={{
                    color: "#ffffff",
                    fontSize: "1.18rem",
                    fontWeight: 500,
                    letterSpacing: "0.01em",
                    textShadow: "0 1px 8px rgba(0, 0, 0, 0.65)",
                  }}
                >
                  {loadingLookup ? "Verifying QR..." : "Find a QR code"}
                </div>

                {cameraActive ? (
                  <div
                    style={{
                      position: "relative",
                      width: "min(72vw, 276px)",
                      height: "min(72vw, 276px)",
                      pointerEvents: "none",
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "30px",
                        height: "30px",
                        borderTop: "3.5px solid #ffffff",
                        borderLeft: "3.5px solid #ffffff",
                        borderTopLeftRadius: "10px",
                        filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.45))",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        top: 0,
                        right: 0,
                        width: "30px",
                        height: "30px",
                        borderTop: "3.5px solid #ffffff",
                        borderRight: "3.5px solid #ffffff",
                        borderTopRightRadius: "10px",
                        filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.45))",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        width: "30px",
                        height: "30px",
                        borderBottom: "3.5px solid #ffffff",
                        borderLeft: "3.5px solid #ffffff",
                        borderBottomLeftRadius: "10px",
                        filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.45))",
                      }}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: 0,
                        right: 0,
                        width: "30px",
                        height: "30px",
                        borderBottom: "3.5px solid #ffffff",
                        borderRight: "3.5px solid #ffffff",
                        borderBottomRightRadius: "10px",
                        filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.45))",
                      }}
                    />
                  </div>
                ) : (
                  <div
                    style={{
                      width: "min(86vw, 320px)",
                      padding: "22px",
                      borderRadius: "20px",
                      background: "rgba(15, 23, 42, 0.9)",
                      color: "#f8fafc",
                      textAlign: "center",
                    }}
                  >
                    <QrCode size={30} style={{ color: "#38bdf8", marginBottom: "8px" }} />
                    <div style={{ fontWeight: 700, marginBottom: "6px" }}>
                      {cameraError ? "Camera Unavailable" : "Opening Camera..."}
                    </div>
                    <p style={{ margin: "0 0 14px", fontSize: "0.86rem", color: "#cbd5e1", lineHeight: 1.45 }}>
                      {cameraError || "Allow camera permission to scan."}
                    </p>
                    <button
                      type="button"
                      onClick={startCamera}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        borderRadius: "12px",
                        border: "none",
                        background: "#0284c7",
                        color: "#ffffff",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Retry Camera
                    </button>
                  </div>
                )}

                <div style={{ height: "18px" }} />
              </div>

              {/* Bottom centered pair of circular buttons: Torch + Gallery Image Icon */}
              {!manualSheetOpen && (
                <div
                  style={{
                    position: "relative",
                    zIndex: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "56px",
                    padding: "16px 24px max(48px, env(safe-area-inset-bottom))",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (torchSupported) {
                        void toggleTorch();
                      } else {
                        onStatus("Flashlight is not supported on this camera.", true);
                      }
                    }}
                    aria-label={torchOn ? "Turn flashlight off" : "Turn flashlight on"}
                    title={torchOn ? "Flashlight On" : "Flashlight"}
                    style={{
                      width: "62px",
                      height: "62px",
                      borderRadius: "999px",
                      border: "none",
                      background: torchOn ? "#facc15" : "rgba(42, 42, 46, 0.72)",
                      color: torchOn ? "#111827" : "#ffffff",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      backdropFilter: "blur(8px)",
                    }}
                  >
                    {torchOn ? <FlashlightOff size={26} /> : <Flashlight size={26} />}
                  </button>

                  <label
                    aria-label="Scan QR from gallery image"
                    title="Upload QR Image"
                    style={{
                      width: "62px",
                      height: "62px",
                      borderRadius: "999px",
                      background: "rgba(42, 42, 46, 0.72)",
                      color: "#ffffff",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                      backdropFilter: "blur(8px)",
                    }}
                  >
                    <ImageIcon size={26} />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleQrImageUpload}
                      style={{ display: "none" }}
                    />
                  </label>
                </div>
              )}

              {/* Slide-up Manual ID Sheet */}
              {manualSheetOpen && (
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
                    padding: "20px 20px max(28px, env(safe-area-inset-bottom))",
                    animation: "sv-sheet-up 0.2s ease",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                    <strong style={{ fontSize: "1.02rem" }}>Enter Sparkverse ID or Task ID</strong>
                    <button
                      type="button"
                      onClick={() => setManualSheetOpen(false)}
                      aria-label="Close manual entry"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#334155",
                        width: "34px",
                        height: "34px",
                        borderRadius: "999px",
                        display: "grid",
                        placeItems: "center",
                        cursor: "pointer",
                      }}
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
            </>
          )}

          {/* FULLSCREEN ERROR / WRONG TRACK SCREEN (No camera around it) */}
          {scanError && !loadingLookup && (
            <div
              style={{
                position: "relative",
                zIndex: 20,
                width: "100%",
                height: "100%",
                background: "#ffffff",
                color: "#0f172a",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                padding: "max(18px, env(safe-area-inset-top)) 20px max(28px, env(safe-area-inset-bottom))",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.8rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#64748b" }}>
                  {trackTitle}
                </span>
                <button
                  type="button"
                  onClick={closeFullscreenScanner}
                  aria-label="Close"
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "999px",
                    border: "none",
                    background: "#f1f5f9",
                    color: "#0f172a",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                  }}
                >
                  <X size={22} />
                </button>
              </div>

              <div style={{ maxWidth: "460px", width: "100%", margin: "0 auto", textAlign: "center" }}>
                <div
                  style={{
                    width: "68px",
                    height: "68px",
                    borderRadius: "999px",
                    background: "#fee2e2",
                    color: "#dc2626",
                    display: "grid",
                    placeItems: "center",
                    margin: "0 auto 16px",
                  }}
                >
                  <AlertCircle size={36} />
                </div>
                <h2 style={{ margin: "0 0 10px", fontSize: "1.55rem", fontWeight: 800 }}>
                  Cannot Check In
                </h2>
                <p style={{ margin: 0, fontSize: "1rem", color: "#475569", lineHeight: 1.55 }}>
                  {scanError}
                </p>
              </div>

              <div style={{ maxWidth: "460px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "10px" }}>
                <button
                  type="button"
                  onClick={handleRescan}
                  style={{
                    width: "100%",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    padding: "14px 16px",
                    borderRadius: "14px",
                    border: "none",
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: "0.96rem",
                    cursor: "pointer",
                  }}
                >
                  <RefreshCw size={17} />
                  <span>Scan Next QR</span>
                </button>
                <button
                  type="button"
                  onClick={closeFullscreenScanner}
                  style={{
                    width: "100%",
                    padding: "13px 16px",
                    borderRadius: "14px",
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#0f172a",
                    fontWeight: 600,
                    fontSize: "0.94rem",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* FULLSCREEN VERIFIED PARTICIPANT DETAILS PAGE (Takes ENTIRE screen, zero camera behind it) */}
          {lookup?.found && profilePerson && !loadingLookup && (
            <div
              style={{
                position: "relative",
                zIndex: 20,
                width: "100%",
                height: "100%",
                background: "#f8fafc",
                color: "#0f172a",
                display: "flex",
                flexDirection: "column",
                overflowY: "auto",
              }}
            >
              {/* Sticky Clean Header */}
              <div
                style={{
                  position: "sticky",
                  top: 0,
                  zIndex: 2,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "max(16px, env(safe-area-inset-top)) 20px 14px",
                  background: "#ffffff",
                  borderBottom: "1px solid #e2e8f0",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: lookup.attendance ? "#15803d" : "#0284c7" }}>
                    {lookup.attendance
                      ? "Checked In"
                      : lookup.isEventQr
                        ? "Verified Event Pass"
                        : "Verified Profile Pass"}
                  </div>
                  <div style={{ fontSize: "0.86rem", fontWeight: 600, color: "#64748b" }}>
                    {trackTitle} · {checkedInCount}/{roster.length} Present
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeFullscreenScanner}
                  aria-label="Close participant details"
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "999px",
                    border: "none",
                    background: "#f1f5f9",
                    color: "#0f172a",
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <X size={22} />
                </button>
              </div>

              {/* Fullscreen Content Body */}
              <div
                style={{
                  flex: 1,
                  width: "100%",
                  maxWidth: "600px",
                  margin: "0 auto",
                  padding: "24px 20px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                {/* Hero Identity Card */}
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "20px",
                    padding: "22px 20px",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      width: "60px",
                      height: "60px",
                      borderRadius: "999px",
                      background: lookup.attendance ? "#dcfce7" : "#e0f2fe",
                      color: lookup.attendance ? "#15803d" : "#0284c7",
                      display: "grid",
                      placeItems: "center",
                      margin: "0 auto 12px",
                    }}
                  >
                    <CheckCircle2 size={32} />
                  </div>
                  <h2 style={{ margin: "0 0 6px", fontSize: "1.65rem", fontWeight: 800, color: "#0f172a" }}>
                    {profilePerson.fullName}
                  </h2>
                  <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginTop: "8px" }}>
                    {lookup.memberId && (
                      <span style={{ padding: "5px 12px", borderRadius: "999px", fontSize: "0.82rem", fontWeight: 700, background: "#e0f2fe", color: "#0369a1" }}>
                        Spark ID: {lookup.memberId}
                      </span>
                    )}
                    {lookup.registrationId && (
                      <span style={{ padding: "5px 12px", borderRadius: "999px", fontSize: "0.82rem", fontWeight: 700, background: "#f3e8ff", color: "#7e22ce" }}>
                        {lookup.registrationId}
                      </span>
                    )}
                  </div>
                </div>

                {/* Group / Individual + Exact Count Card */}
                {primaryReg && (
                  <div
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "18px",
                      padding: "18px",
                      display: "flex",
                      alignItems: "center",
                      gap: "14px",
                    }}
                  >
                    <div
                      style={{
                        width: "48px",
                        height: "48px",
                        borderRadius: "14px",
                        background: "#e0f2fe",
                        color: "#0284c7",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      {participantCount > 1 ? <Users size={24} /> : <UserRound size={24} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#0284c7" }}>
                        {primaryReg.trackTitle}
                      </div>
                      <strong style={{ display: "block", fontSize: "1.18rem", color: "#0f172a", marginTop: "2px" }}>
                        {participantCount > 1
                          ? `Team · ${participantCount} Participants${primaryReg.teamName ? ` (${primaryReg.teamName})` : ""}`
                          : "Individual · 1 Participant"}
                      </strong>
                      {primaryReg.teamMembers && (
                        <div style={{ fontSize: "0.88rem", color: "#475569", marginTop: "4px" }}>
                          Team Members: {primaryReg.teamMembers}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Full Participant Details Card */}
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "18px",
                    padding: "18px",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: "16px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Mobile Number</div>
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "#0f172a", marginTop: "2px" }}>{profilePerson.mobileNumber}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Roll No. / Student ID</div>
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "#0f172a", marginTop: "2px" }}>{profilePerson.studentId}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Department &amp; Year</div>
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "#0f172a", marginTop: "2px" }}>{profilePerson.department} · {profilePerson.yearOfStudy}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Email Address</div>
                    <div style={{ fontSize: "0.96rem", fontWeight: 600, color: "#0f172a", marginTop: "2px", wordBreak: "break-word" }}>{profilePerson.email}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Institution</div>
                    <div style={{ fontSize: "0.96rem", fontWeight: 600, color: "#0f172a", marginTop: "2px" }}>{profilePerson.collegeName}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Attendance Status</div>
                    <div style={{ fontSize: "0.96rem", fontWeight: 700, color: lookup.attendance ? "#15803d" : "#64748b", marginTop: "2px" }}>
                      {lookup.attendance
                        ? `Present (${new Date(lookup.attendance.checkedInAt).toLocaleTimeString()})`
                        : "Pending Check-In"}
                    </div>
                  </div>
                </div>

                {/* Additional Tracks if registered for more than 1 */}
                {lookup.registrations.length > 1 && (
                  <div
                    style={{
                      background: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "18px",
                      padding: "18px",
                    }}
                  >
                    <div style={{ fontSize: "0.74rem", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: "10px" }}>
                      All Registered Tracks ({lookup.registrations.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {lookup.registrations.map((reg) => (
                        <div
                          key={reg.registrationId}
                          style={{
                            padding: "10px 12px",
                            borderRadius: "12px",
                            background: "#f8fafc",
                            border: "1px solid #e2e8f0",
                            fontSize: "0.88rem",
                          }}
                        >
                          <strong style={{ color: "#0f172a" }}>{reg.trackTitle}</strong>
                          <div style={{ color: "#475569", marginTop: "2px" }}>
                            {reg.registrationId} ·{" "}
                            {reg.participationType === "team"
                              ? `Team (${reg.teamSize}${reg.teamName ? ` · ${reg.teamName}` : ""})`
                              : "Individual (1)"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Bottom Action Bar */}
              <div
                style={{
                  position: "sticky",
                  bottom: 0,
                  zIndex: 2,
                  background: "#ffffff",
                  borderTop: "1px solid #e2e8f0",
                  padding: "14px 20px max(20px, env(safe-area-inset-bottom))",
                }}
              >
                <div style={{ maxWidth: "600px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "10px" }}>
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
                        padding: "14px",
                        borderRadius: "14px",
                        border: "1px solid #fecaca",
                        background: "#fef2f2",
                        color: "#b91c1c",
                        fontWeight: 700,
                        fontSize: "0.96rem",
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
                        padding: "15px",
                        borderRadius: "14px",
                        border: "none",
                        background: "#16a34a",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "1rem",
                        cursor: "pointer",
                      }}
                    >
                      <UserCheck size={19} />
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
                        padding: "13px 14px",
                        borderRadius: "14px",
                        border: "none",
                        background: "#0284c7",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.94rem",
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
                        padding: "13px 20px",
                        borderRadius: "14px",
                        border: "1px solid #cbd5e1",
                        background: "#f8fafc",
                        color: "#0f172a",
                        fontWeight: 600,
                        fontSize: "0.94rem",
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
