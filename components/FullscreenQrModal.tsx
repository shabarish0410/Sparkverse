"use client";

import { useEffect } from "react";
import { Download, Lock, Printer, QrCode, X } from "lucide-react";

export interface FullscreenQrItem {
  qrDataUrl: string;
  badge: string;
  title: string;
  subtitle?: string;
  code: string;
  meta?: string;
  note?: string;
  fileName: string;
  coordinatorOnly?: boolean;
}

export default function FullscreenQrModal({
  item,
  onClose,
}: {
  item: FullscreenQrItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [item, onClose]);

  if (!item) return null;

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = item.qrDataUrl;
    a.download = `${item.fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}_QR.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${item.title} QR code`}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(3, 7, 18, 0.96)",
        backdropFilter: "blur(8px)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
        color: "#f8fafc",
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close fullscreen QR"
        style={{
          position: "fixed",
          top: "18px",
          right: "18px",
          width: "44px",
          height: "44px",
          borderRadius: "999px",
          border: "1px solid rgba(255,255,255,0.22)",
          background: "rgba(15, 23, 42, 0.9)",
          color: "#ffffff",
          display: "grid",
          placeItems: "center",
          cursor: "pointer",
          zIndex: 10000,
        }}
      >
        <X size={22} />
      </button>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: "430px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "5px 12px",
            borderRadius: "999px",
            fontSize: "0.74rem",
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            background: item.coordinatorOnly
              ? "rgba(192, 132, 252, 0.18)"
              : "rgba(0, 157, 255, 0.18)",
            color: item.coordinatorOnly ? "#d8b4fe" : "#38bdf8",
            border: `1px solid ${item.coordinatorOnly ? "rgba(192,132,252,0.4)" : "rgba(56,189,248,0.4)"}`,
          }}
        >
          {item.coordinatorOnly ? <Lock size={13} /> : <QrCode size={13} />}
          <span>{item.badge}</span>
        </div>

        <div>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.45rem", fontWeight: 800, color: "#ffffff" }}>
            {item.title}
          </h2>
          {item.subtitle && (
            <p style={{ margin: 0, fontSize: "0.92rem", color: "#cbd5e1", fontWeight: 600 }}>
              {item.subtitle}
            </p>
          )}
        </div>

        <div
          style={{
            background: "#ffffff",
            padding: "18px",
            borderRadius: "20px",
            boxShadow: "0 24px 64px rgba(0, 0, 0, 0.55)",
          }}
        >
          <img
            src={item.qrDataUrl}
            alt={`Fullscreen QR code for ${item.title}`}
            style={{
              width: "min(74vw, 310px)",
              height: "min(74vw, 310px)",
              display: "block",
            }}
          />
        </div>

        <div
          style={{
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            fontSize: "0.92rem",
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: "#ffffff",
          }}
        >
          {item.code}
        </div>

        {item.meta && (
          <div style={{ fontSize: "0.88rem", color: "#94a3b8", lineHeight: 1.45 }}>
            {item.meta}
          </div>
        )}

        {item.note && (
          <div
            style={{
              fontSize: "0.78rem",
              color: "#cbd5e1",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: "10px",
              padding: "8px 12px",
              lineHeight: 1.4,
            }}
          >
            {item.note}
          </div>
        )}

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", justifyContent: "center", marginTop: "4px" }}>
          <button
            type="button"
            onClick={handleDownload}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "10px 16px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.08)",
              color: "#ffffff",
              fontSize: "0.86rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Download size={15} />
            <span>Download QR</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "10px 16px",
              borderRadius: "10px",
              border: "1px solid rgba(255,255,255,0.22)",
              background: "rgba(255,255,255,0.08)",
              color: "#ffffff",
              fontSize: "0.86rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Printer size={15} />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "10px 18px",
              borderRadius: "10px",
              border: "none",
              background: "#009dff",
              color: "#ffffff",
              fontSize: "0.86rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <X size={15} />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
  );
}
