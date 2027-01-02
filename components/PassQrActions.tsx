"use client";

import { Download, Printer } from "lucide-react";

export default function PassQrActions({
  qrDataUrl,
  fileName,
}: {
  qrDataUrl: string;
  fileName: string;
}) {
  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `${fileName.replace(/[^a-zA-Z0-9_-]/g, "_")}_QR.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginTop: "10px" }}>
      <button
        type="button"
        onClick={handleDownload}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "7px 12px",
          borderRadius: "8px",
          border: "1px solid var(--line)",
          background: "var(--bg)",
          color: "var(--ink)",
          fontSize: "0.8rem",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <Download size={14} aria-hidden="true" />
        <span>Download QR</span>
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          padding: "7px 12px",
          borderRadius: "8px",
          border: "1px solid var(--line)",
          background: "var(--bg)",
          color: "var(--ink)",
          fontSize: "0.8rem",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <Printer size={14} aria-hidden="true" />
        <span>Print Pass</span>
      </button>
    </div>
  );
}
