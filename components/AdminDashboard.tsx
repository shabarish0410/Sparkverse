"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  ImagePlus,
  LayoutGrid,
  LogOut,
  Menu,
  Pencil,
  Plus,
  QrCode,
  Save,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
} from "lucide-react";
import AttendanceScannerPanel from "@/components/AttendanceScannerPanel";
import CoordinatorSettingsModal from "@/components/CoordinatorSettingsModal";
import EventRegistrationsPanel from "@/components/EventRegistrationsPanel";
import ThemeToggle from "@/components/ThemeToggle";
import type { AdminProfile } from "@/components/CoordinatorLoginModal";
import { buildPassHref, buildPublicPassUrl } from "@/lib/pass-url";
import { tracks as defaultTracks } from "@/data/tracks";
import type { SiteContent, SiteSectionKey, TrackOverride } from "@/lib/cms";
import type { CoordinatorRecord } from "@/lib/db";

type MainTab = "attendance" | "registrations" | "coordinators" | "hero" | "tracks" | "sections";
type SectionSubTab = "about" | "experiences" | "timeline" | "people" | "gallery" | "footer";

interface ImageUploaderProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
  onStatus: (msg: string, isError?: boolean) => void;
}

function ImageUploader({ label, value, onChange, onStatus }: ImageUploaderProps) {
  const [uploading, setUploading] = useState(false);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        onStatus(data.error || "Image upload failed.", true);
      } else {
        onChange(data.url);
        onStatus(`${label} uploaded.`);
      }
    } catch {
      onStatus("Network error while uploading image.", true);
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  return (
    <div className="admin-upload-box">
      {value ? (
        <img src={value} alt={label} className="admin-upload-preview" />
      ) : (
        <div className="admin-upload-preview" style={{ display: "grid", placeItems: "center" }}>
          <ImagePlus size={20} />
        </div>
      )}
      <div className="admin-upload-meta">
        <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{label}</span>
        <div className="admin-upload-actions">
          <label className="admin-btn-ghost" style={{ padding: "6px 11px", fontSize: "0.78rem" }}>
            <Upload size={14} />
            <span>{uploading ? "Uploading..." : value ? "Replace Image" : "Upload Image"}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleFile}
              disabled={uploading}
              style={{ display: "none" }}
            />
          </label>
          {value && (
            <button
              type="button"
              className="admin-btn-danger"
              style={{ padding: "6px 10px", fontSize: "0.78rem" }}
              onClick={() => onChange("")}
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboard({
  admin: initialAdmin,
  initialContent,
  initialCoordinators,
  initialAccounts = [],
  initialRegistrationCount = 0,
  initialParticipantCount = 0,
  isEphemeralStorage = false,
}: {
  admin: AdminProfile;
  initialContent: SiteContent;
  initialCoordinators: CoordinatorRecord[];
  initialAccounts?: AdminProfile[];
  initialRegistrationCount?: number;
  initialParticipantCount?: number;
  isEphemeralStorage?: boolean;
}) {
  const [currentAdmin, setCurrentAdmin] = useState<AdminProfile>(initialAdmin);
  const admin = currentAdmin;
  const isChiefAdmin = !admin.assignedTrackId || admin.assignedTrackId === "all";
  const trackLabel = isChiefAdmin
    ? "All Tracks (Chief Admin)"
    : defaultTracks.find((t) => t.id === admin.assignedTrackId)?.title || admin.assignedTrackId || "Assigned Track";

  const [tab, setTab] = useState<MainTab>(isChiefAdmin ? "coordinators" : "attendance");
  const [sectionTab, setSectionTab] = useState<SectionSubTab>("about");
  const [content, setContent] = useState<SiteContent>(initialContent);
  const [coordinators, setCoordinators] = useState<CoordinatorRecord[]>(initialCoordinators);
  const [adminAccounts, setAdminAccounts] = useState<AdminProfile[]>(initialAccounts);
  const [accountForm, setAccountForm] = useState({
    adminId: "",
    name: "",
    role: "Track Coordinator",
    assignedTrackId: "innovation",
    password: "",
  });
  const [status, setStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [coordQrUrl, setCoordQrUrl] = useState("");

  useEffect(() => {
    QRCode.toDataURL(buildPublicPassUrl(admin.adminId, admin.passToken), {
      width: 180,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0b1a2a", light: "#ffffff" },
    })
      .then((url) => setCoordQrUrl(url))
      .catch(() => {});
  }, [admin.adminId, admin.passToken]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Backspace") return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const editable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);
      if (!editable) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!isChiefAdmin) return;
    fetch("/api/admin/accounts", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { accounts: [] }))
      .then((data: { accounts?: AdminProfile[] }) => {
        if (data.accounts) setAdminAccounts(data.accounts);
      })
      .catch(() => {});
  }, [isChiefAdmin]);

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    const isEditing = Boolean(accountForm.adminId);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(accountForm),
      });
      const json = (await res.json()) as { account?: AdminProfile; accounts?: AdminProfile[]; error?: string };
      if (!res.ok || !json.accounts) {
        notify(json.error || "Unable to save coordinator login.", true);
      } else {
        setAdminAccounts(json.accounts);
        setAccountForm({
          adminId: "",
          name: "",
          role: "Track Coordinator",
          assignedTrackId: "innovation",
          password: "",
        });
        notify(
          isEditing
            ? `Updated coordinator login ${json.account?.adminId ?? ""}!`
            : `Coordinator login created! Generated ID: ${json.account?.adminId ?? ""}`,
        );
      }
    } catch {
      notify("Network error while saving coordinator login.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async (adminId: string) => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/admin/accounts?adminId=${encodeURIComponent(adminId)}`, {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      });
      const json = (await res.json()) as { accounts?: AdminProfile[]; error?: string };
      if (!res.ok || !json.accounts) {
        notify(json.error || "Unable to remove coordinator login.", true);
      } else {
        setAdminAccounts(json.accounts);
        if (accountForm.adminId === adminId) {
          setAccountForm({
            adminId: "",
            name: "",
            role: "Track Coordinator",
            assignedTrackId: "innovation",
            password: "",
          });
        }
        notify(`Removed coordinator login ${adminId}.`);
      }
    } catch {
      notify("Network error while removing coordinator login.", true);
    } finally {
      setSaving(false);
    }
  };

  // Coordinator form state
  const [coordForm, setCoordForm] = useState({
    id: "",
    trackId: "all",
    name: "",
    role: "",
    association: "Spark Innovation Centre",
    phone: "",
    email: "",
    photoUrl: "",
    sortOrder: 0,
  });

  // Track editor selection
  const [selectedTrackId, setSelectedTrackId] = useState<string>(defaultTracks[0].id);

  const notify = (text: string, isError = false) => {
    setStatus({ text, isError });
  };

  useEffect(() => {
    if (!status) return;
    const t = window.setTimeout(() => setStatus(null), status.isError ? 7000 : 4500);
    return () => window.clearTimeout(t);
  }, [status]);

  const saveSection = async <K extends SiteSectionKey>(section: K, data: SiteContent[K]) => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ section, data }),
      });
      const json = (await res.json().catch(() => ({}))) as { content?: SiteContent; error?: string };
      if (!res.ok || !json.content) {
        notify(json.error || "Unable to save changes.", true);
      } else {
        setContent(json.content);
        notify(`Saved "${section}" changes.`);
      }
    } catch {
      notify("Network error while saving.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleCoordSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/coordinators", {
        method: coordForm.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify(coordForm),
      });
      const json = (await res.json().catch(() => ({}))) as { coordinators?: CoordinatorRecord[]; error?: string };
      if (!res.ok || !json.coordinators) {
        notify(json.error || "Unable to save coordinator.", true);
      } else {
        setCoordinators(json.coordinators);
        const wasEdit = Boolean(coordForm.id);
        setCoordForm({
          id: "",
          trackId: "all",
          name: "",
          role: "",
          association: "Spark Innovation Centre",
          phone: "",
          email: "",
          photoUrl: "",
          sortOrder: 0,
        });
        notify(wasEdit ? "Coordinator updated." : "Coordinator added.");
      }
    } catch {
      notify("Network error while saving coordinator.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCoord = async (id: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/coordinators?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as { coordinators?: CoordinatorRecord[]; error?: string };
      if (!res.ok || !json.coordinators) {
        notify(json.error || "Unable to delete coordinator.", true);
      } else {
        setCoordinators(json.coordinators);
        if (coordForm.id === id) {
          setCoordForm({
            id: "",
            trackId: "all",
            name: "",
            role: "",
            association: "Spark Innovation Centre",
            phone: "",
            email: "",
            photoUrl: "",
            sortOrder: 0,
          });
        }
        notify("Coordinator removed.");
      }
    } catch {
      notify("Network error while deleting coordinator.", true);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.assign("/");
  };

  const currentTrackOverride: TrackOverride =
    content.tracks.items.find((item) => item.id === selectedTrackId) || content.tracks.items[0];

  const updateTrackOverride = (patch: Partial<TrackOverride>) => {
    setContent((prev) => ({
      ...prev,
      tracks: {
        ...prev.tracks,
        items: prev.tracks.items.map((item) =>
          item.id === selectedTrackId ? { ...item, ...patch } : item,
        ),
      },
    }));
  };

  const navItems: Array<{ id: MainTab; label: string; Icon: typeof QrCode }> = [
    {
      id: "attendance",
      label: isChiefAdmin ? "QR Attendance" : "My Track QR",
      Icon: QrCode,
    },
    { id: "registrations", label: "Registrations", Icon: ClipboardList },
    ...(isChiefAdmin
      ? [
          { id: "coordinators" as const, label: "Coordinators", Icon: Users },
          { id: "hero" as const, label: "Hero & Banners", Icon: Sparkles },
          { id: "tracks" as const, label: "Tracks & Form", Icon: LayoutGrid },
          { id: "sections" as const, label: "Page Sections", Icon: Pencil },
        ]
      : []),
  ];

  const coordSidebarContent = (
    <>
      <div className="hub-side-head">
        <div className="hub-side-title">
          <QrCode size={15} aria-hidden="true" />
          <span>Coordinator Pass</span>
        </div>
        <span className="hub-side-count">{isChiefAdmin ? "ALL" : "1"}</span>
      </div>

      <div className="hub-pass-card hub-pass-card-primary">
        <div className="hub-pass-card-top">
          <div style={{ minWidth: 0 }}>
            <span className="hub-pass-eyebrow">{isChiefAdmin ? "CHIEF ADMIN" : "TRACK COORDINATOR"}</span>
            <strong className="hub-pass-id">{admin.adminId}</strong>
            <span className="hub-pass-sub">{admin.name}</span>
          </div>
          {coordQrUrl && (
            <img src={coordQrUrl} alt={`Coordinator pass QR for ${admin.adminId}`} className="hub-pass-qr" />
          )}
        </div>
        <div className="hub-pass-card-foot">
          <span>{trackLabel}</span>
          <Link href={buildPassHref(admin.adminId, admin.passToken)} className="hub-pass-link">
            Open <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      <div className="hub-side-divider">
        <span>STUDIO SECTIONS</span>
      </div>

      <nav className="hub-side-nav" aria-label="Coordinator studio navigation">
        {navItems.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`hub-side-nav-btn${tab === id ? " is-active" : ""}`}
            onClick={() => {
              setTab(id);
              setMobileMenuOpen(false);
            }}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="hub-side-actions">
        <button
          type="button"
          className="hub-btn-ghost hub-btn-sm"
          style={{ width: "100%", justifyContent: "flex-start" }}
          onClick={() => {
            setMobileMenuOpen(false);
            setSettingsOpen(true);
          }}
        >
          <Settings size={14} aria-hidden="true" />
          <span>Profile &amp; Password</span>
        </button>
        <Link
          href="/"
          target="_blank"
          className="hub-btn-ghost hub-btn-sm"
          style={{ width: "100%", justifyContent: "flex-start" }}
        >
          <ExternalLink size={14} aria-hidden="true" />
          <span>View Live Site</span>
        </Link>
        <button
          type="button"
          className="hub-btn-ghost hub-btn-sm"
          style={{ width: "100%", justifyContent: "flex-start", color: "#ef4444" }}
          onClick={handleLogout}
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="hub-shell admin-shell">
      <header className="hub-topbar">
        <div className="hub-topbar-inner">
          <div className="hub-topbar-left">
            <Link href="/" className="wordmark" aria-label="Sparkverse home">
              <span className="brand-mark" aria-hidden="true">
                <img src="/sparkverse-mark.png" alt="" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
              </span>
              <span className="wordmark-text">
                SPARK<span>VERSE</span>
              </span>
            </Link>
            <span className="hub-portal-pill">Coordinator Studio</span>
          </div>

          <div className="hub-topbar-actions">
            <button
              type="button"
              className="hub-mobile-pass-btn"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={14} aria-hidden="true" />
              <span>Menu &amp; Pass</span>
            </button>
            <ThemeToggle />
            <button
              type="button"
              className="hub-btn-ghost"
              onClick={() => setSettingsOpen(true)}
            >
              <UserRound size={14} aria-hidden="true" />
              <span>{admin.name.split(" ")[0]}</span>
              <span className="hub-id-chip">{admin.adminId}</span>
            </button>
            <button
              type="button"
              className="hub-btn-icon"
              aria-label="Sign out"
              title="Sign out"
              onClick={handleLogout}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      <div className="hub-layout">
        <aside className="hub-sidebar" aria-label="Coordinator pass and navigation">
          {coordSidebarContent}
        </aside>

        {mobileMenuOpen && (
          <div
            className="hub-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Coordinator studio menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div className="hub-drawer" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="hub-drawer-close"
                aria-label="Close studio menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X size={18} />
              </button>
              {coordSidebarContent}
            </div>
          </div>
        )}

        <main className="hub-main">
          <div className="hub-welcome">
            <div>
              <h1>{admin.name}</h1>
              <p>
                <span>{admin.adminId}</span> · {admin.role} · {trackLabel}
              </p>
            </div>
            <div className="hub-welcome-stats">
              <div className="hub-stat-box">
                <strong>{initialRegistrationCount}</strong>
                <span>{isChiefAdmin ? "All Registrations" : "Track Registrations"}</span>
              </div>
              <div className="hub-stat-box">
                <strong>{initialParticipantCount}</strong>
                <span>Participants</span>
              </div>
              {isChiefAdmin ? (
                <div className="hub-stat-box">
                  <strong>{coordinators.length}</strong>
                  <span>Coordinators</span>
                </div>
              ) : (
                <div className="hub-stat-box">
                  <strong>1</strong>
                  <span>Assigned Track</span>
                </div>
              )}
            </div>
          </div>

          {isEphemeralStorage && (
            <div
              className="admin-toast is-err"
              role="note"
              style={{
                marginBottom: "16px",
                background: "rgba(245, 158, 11, 0.12)",
                color: "var(--ink)",
                border: "1px solid rgba(245, 158, 11, 0.35)",
              }}
            >
              <span>
                <strong>Temporary serverless storage active:</strong> Vercel is currently running SQLite in ephemeral{" "}
                <code>/tmp</code> memory (no cloud database URL connected). Saved edits, uploads, coordinators, and student accounts may not persist across separate server instances or redeploys until a Postgres database (e.g. Supabase / Neon) is connected.
              </span>
            </div>
          )}

          {status && (
            <div
              className={`admin-toast admin-toast-floating ${status.isError ? "is-err" : "is-ok"}`}
              role="status"
            >
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{status.text}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setStatus(null)}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  padding: "2px",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <X size={15} />
              </button>
            </div>
          )}

          <nav className="hub-nav" aria-label="Studio tabs">
            {navItems.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`hub-nav-btn${tab === id ? " is-active" : ""}`}
                onClick={() => setTab(id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

        {tab === "attendance" && (
          <AttendanceScannerPanel
            assignedTrackId={admin.assignedTrackId || "all"}
            onStatus={notify}
          />
        )}

        {tab === "registrations" && (
          <EventRegistrationsPanel
            assignedTrackId={admin.assignedTrackId || "all"}
            onStatus={notify}
          />
        )}

        {isChiefAdmin && tab === "coordinators" && (
          <div className="admin-grid-2">
            <form className="admin-card" onSubmit={handleCoordSubmit}>
              <h2>{coordForm.id ? "Edit Coordinator" : "Add Coordinator"}</h2>
              <p className="admin-card-sub">
                Coordinators appear on their assigned track page under &ldquo;Meet Your Coordinators&rdquo;.
              </p>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label htmlFor="coord-track">Assigned Track</label>
                  <select
                    id="coord-track"
                    value={coordForm.trackId}
                    onChange={(e) => setCoordForm((p) => ({ ...p, trackId: e.target.value }))}
                  >
                    <option value="all">All Tracks</option>
                    {defaultTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="admin-field">
                  <label htmlFor="coord-order">Display Order</label>
                  <input
                    id="coord-order"
                    type="number"
                    value={coordForm.sortOrder}
                    onChange={(e) =>
                      setCoordForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 0 }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="coord-name">Full Name *</label>
                  <input
                    id="coord-name"
                    type="text"
                    required
                    placeholder="e.g. Ananya Rao"
                    value={coordForm.name}
                    onChange={(e) => setCoordForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="coord-role">Designation / Role *</label>
                  <input
                    id="coord-role"
                    type="text"
                    required
                    placeholder="e.g. Track Lead"
                    value={coordForm.role}
                    onChange={(e) => setCoordForm((p) => ({ ...p, role: e.target.value }))}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="coord-assoc">Association</label>
                  <input
                    id="coord-assoc"
                    type="text"
                    value={coordForm.association}
                    onChange={(e) => setCoordForm((p) => ({ ...p, association: e.target.value }))}
                  />
                </div>
                <div className="admin-field">
                  <label htmlFor="coord-phone">Phone</label>
                  <input
                    id="coord-phone"
                    type="text"
                    placeholder="+91 98765 43210"
                    value={coordForm.phone}
                    onChange={(e) => setCoordForm((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <label htmlFor="coord-email">Email Address</label>
                  <input
                    id="coord-email"
                    type="email"
                    placeholder="coordinator@college.edu"
                    value={coordForm.email}
                    onChange={(e) => setCoordForm((p) => ({ ...p, email: e.target.value }))}
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <ImageUploader
                    label="Coordinator Photograph"
                    value={coordForm.photoUrl}
                    onChange={(url) => setCoordForm((p) => ({ ...p, photoUrl: url }))}
                    onStatus={notify}
                  />
                </div>
              </div>
              <div style={{ display: "flex", gap: "10px", marginTop: "18px" }}>
                <button type="submit" className="admin-btn-primary" disabled={saving}>
                  <Plus size={15} />
                  <span>{coordForm.id ? "Update Coordinator" : "Add Coordinator"}</span>
                </button>
                {coordForm.id && (
                  <button
                    type="button"
                    className="admin-btn-ghost"
                    onClick={() =>
                      setCoordForm({
                        id: "",
                        trackId: "all",
                        name: "",
                        role: "",
                        association: "Spark Innovation Centre",
                        phone: "",
                        email: "",
                        photoUrl: "",
                        sortOrder: 0,
                      })
                    }
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>

            <div className="admin-card">
              <h2>Active Coordinators ({coordinators.length})</h2>
              <p className="admin-card-sub">
                Added coordinators immediately replace placeholder cards on their track pages.
              </p>
              {coordinators.length === 0 ? (
                <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
                  No custom coordinators added yet. Track pages currently show placeholder cards.
                </p>
              ) : (
                <div className="admin-coord-list">
                  {coordinators.map((c) => (
                    <div key={c.id} className="admin-coord-item">
                      {c.photoUrl ? (
                        <img src={c.photoUrl} alt={c.name} className="admin-coord-avatar" />
                      ) : (
                        <div className="admin-coord-avatar">
                          <UserRound size={22} />
                        </div>
                      )}
                      <div className="admin-coord-info">
                        <strong>{c.name}</strong>
                        <span>
                          {c.role} · {c.trackId === "all" ? "All Tracks" : c.trackId}
                        </span>
                        <span>{c.email || c.phone || c.association}</span>
                      </div>
                      <button
                        type="button"
                        className="admin-btn-ghost"
                        style={{ padding: "7px 10px" }}
                        aria-label={`Edit ${c.name}`}
                        onClick={() => {
                          setCoordForm(c);
                          document.getElementById("coord-name")?.scrollIntoView({ behavior: "smooth", block: "center" });
                          setTimeout(() => document.getElementById("coord-name")?.focus(), 250);
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="admin-btn-danger"
                        style={{ padding: "7px 10px" }}
                        aria-label={`Delete ${c.name}`}
                        onClick={() => handleDeleteCoord(c.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-card" style={{ gridColumn: "1 / -1" }}>
              <h2>Coordinator Login Accounts &amp; Track Shortcuts</h2>
              <p className="admin-card-sub">
                Create track-specific coordinator login IDs so each coordinator can sign in and view only their own track&apos;s participations. Chief Admin (<strong>COORD-01</strong>) sees all registrations.
              </p>

              <form onSubmit={handleCreateAccount} className="admin-form-grid" style={{ marginBottom: "20px" }}>
                <div className="admin-field">
                  <label>Coordinator Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Priya Nair"
                    value={accountForm.name}
                    onChange={(e) => setAccountForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div className="admin-field">
                  <label>Track Access Shortcut *</label>
                  <select
                    value={accountForm.assignedTrackId}
                    onChange={(e) => setAccountForm((p) => ({ ...p, assignedTrackId: e.target.value }))}
                  >
                    <option value="all">All Tracks (Full Admin)</option>
                    {defaultTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} Only
                      </option>
                    ))}
                  </select>
                </div>
                <div className="admin-field">
                  <label>Role / Title</label>
                  <input
                    type="text"
                    placeholder="e.g. Track Coordinator"
                    value={accountForm.role}
                    onChange={(e) => setAccountForm((p) => ({ ...p, role: e.target.value }))}
                  />
                </div>
                <div className="admin-field">
                  <label>
                    {accountForm.adminId ? "New Password (optional)" : "Login Password *"}
                  </label>
                  <input
                    type="password"
                    required={!accountForm.adminId}
                    placeholder={
                      accountForm.adminId
                        ? "Leave blank to keep current password"
                        : "At least 6 characters"
                    }
                    value={accountForm.password}
                    onChange={(e) => setAccountForm((p) => ({ ...p, password: e.target.value }))}
                  />
                </div>
                <div className="admin-field admin-field-full" style={{ flexDirection: "row", gap: "10px" }}>
                  <button type="submit" className="admin-btn-primary" disabled={saving} style={{ width: "fit-content" }}>
                    <Plus size={15} />
                    <span>
                      {accountForm.adminId
                        ? `Update ${accountForm.adminId}`
                        : "Create Track Coordinator Login"}
                    </span>
                  </button>
                  {accountForm.adminId && (
                    <button
                      type="button"
                      className="admin-btn-ghost"
                      onClick={() =>
                        setAccountForm({
                          adminId: "",
                          name: "",
                          role: "Track Coordinator",
                          assignedTrackId: "innovation",
                          password: "",
                        })
                      }
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>

              <div className="admin-coord-list">
                {adminAccounts.map((acc) => (
                  <div key={acc.adminId} className="admin-coord-item">
                    <div className="admin-coord-info">
                      <strong>
                        {acc.adminId} — {acc.name}
                      </strong>
                      <span>
                        {acc.role} · Access:{" "}
                        {acc.assignedTrackId === "all" ? "All Tracks (Admin)" : `${acc.assignedTrackId} Track Only`}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="admin-btn-ghost"
                      style={{ padding: "7px 10px" }}
                      aria-label={`Edit ${acc.adminId}`}
                      onClick={() => {
                        setAccountForm({
                          adminId: acc.adminId,
                          name: acc.name,
                          role: acc.role,
                          assignedTrackId: acc.assignedTrackId || "all",
                          password: "",
                        });
                        notify(`Editing login account ${acc.adminId} — update fields above and click Update.`);
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    {acc.adminId !== "COORD-01" && (
                      <button
                        type="button"
                        className="admin-btn-danger"
                        style={{ padding: "7px 10px" }}
                        aria-label={`Remove ${acc.adminId}`}
                        onClick={() => handleDeleteAccount(acc.adminId)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {isChiefAdmin && tab === "hero" && (
          <div className="admin-card">
            <h2>Hero Section, Banner &amp; Site Logo / Icon</h2>
            <p className="admin-card-sub">
              Update the top hero headline, tagline, CTA buttons, site logo icon, and optional background banner image. Changes go live immediately after saving.
            </p>
            <div className="admin-form-grid">
              <div className="admin-field">
                <label>Kicker Badge</label>
                <input
                  type="text"
                  value={content.hero.kicker}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, kicker: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Tagline</label>
                <input
                  type="text"
                  value={content.hero.tagline}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, tagline: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Main Title</label>
                <input
                  type="text"
                  value={content.hero.titleMain}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, titleMain: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Accent Title</label>
                <input
                  type="text"
                  value={content.hero.titleAccent}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, titleAccent: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field admin-field-full">
                <label>Hero Description</label>
                <textarea
                  value={content.hero.description}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, description: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Primary CTA</label>
                <input
                  type="text"
                  value={content.hero.primaryCta}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, primaryCta: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Secondary CTA</label>
                <input
                  type="text"
                  value={content.hero.secondaryCta}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, secondaryCta: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Origin Label</label>
                <input
                  type="text"
                  value={content.hero.originLabel}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, originLabel: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field">
                <label>Origin Value</label>
                <input
                  type="text"
                  value={content.hero.originValue}
                  onChange={(e) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, originValue: e.target.value } }))
                  }
                />
              </div>
              <div className="admin-field admin-field-full">
                <ImageUploader
                  label="Site Logo / Icon (header, footer & brand mark)"
                  value={content.hero.logoImageUrl || ""}
                  onChange={(url) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, logoImageUrl: url } }))
                  }
                  onStatus={notify}
                />
                {!content.hero.logoImageUrl && (
                  <small style={{ color: "var(--muted)", fontSize: "0.78rem" }}>
                    Currently using the default Sparkverse icon (<code>/sparkverse-mark.png</code>). Upload any PNG/SVG/WebP to replace it site-wide.
                  </small>
                )}
              </div>
              <div className="admin-field admin-field-full">
                <ImageUploader
                  label="Hero Background Banner Image"
                  value={content.hero.bannerImageUrl}
                  onChange={(url) =>
                    setContent((p) => ({ ...p, hero: { ...p.hero, bannerImageUrl: url } }))
                  }
                  onStatus={notify}
                />
              </div>
            </div>
            <div style={{ marginTop: "18px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="admin-btn-primary"
                disabled={saving}
                onClick={() => saveSection("hero", content.hero)}
              >
                <Save size={15} />
                <span>{saving ? "Saving..." : "Save Hero & Banner"}</span>
              </button>
              <Link href="/" target="_blank" className="admin-btn-ghost">
                <ExternalLink size={14} />
                <span>Preview Homepage</span>
              </Link>
            </div>
          </div>
        )}

        {isChiefAdmin && tab === "tracks" && (
          <>
            <div className="admin-card">
              <h2>Choose Your Track — Section &amp; Track Editor</h2>
              <p className="admin-card-sub">
                Edit the Choose Your Track section heading and customize any of the 5 tracks (names, descriptions, guidelines, rules, logos &amp; banners).
              </p>
              <div className="admin-form-grid" style={{ marginBottom: "18px" }}>
                <div className="admin-field">
                  <label>Section Label</label>
                  <input
                    type="text"
                    value={content.tracks.label}
                    onChange={(e) =>
                      setContent((p) => ({ ...p, tracks: { ...p.tracks, label: e.target.value } }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Section Heading</label>
                  <input
                    type="text"
                    value={content.tracks.heading}
                    onChange={(e) =>
                      setContent((p) => ({ ...p, tracks: { ...p.tracks, heading: e.target.value } }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Heading Accent</label>
                  <input
                    type="text"
                    value={content.tracks.headingAccent}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        tracks: { ...p.tracks, headingAccent: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Section Intro</label>
                  <input
                    type="text"
                    value={content.tracks.intro}
                    onChange={(e) =>
                      setContent((p) => ({ ...p, tracks: { ...p.tracks, intro: e.target.value } }))
                    }
                  />
                </div>
              </div>

              <div className="admin-subtabs">
                {content.tracks.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-subtab${selectedTrackId === item.id ? " is-active" : ""}`}
                    onClick={() => setSelectedTrackId(item.id)}
                  >
                    {item.title}
                  </button>
                ))}
              </div>

              <div className="admin-form-grid">
                <div className="admin-field">
                  <label>Track Name</label>
                  <input
                    type="text"
                    value={currentTrackOverride.title}
                    onChange={(e) => updateTrackOverride({ title: e.target.value })}
                  />
                </div>
                <div className="admin-field">
                  <label>Track Label / Tagline</label>
                  <input
                    type="text"
                    value={currentTrackOverride.label}
                    onChange={(e) => updateTrackOverride({ label: e.target.value })}
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <label>Track Description</label>
                  <textarea
                    value={currentTrackOverride.description}
                    onChange={(e) => updateTrackOverride({ description: e.target.value })}
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <label>Objectives (one per line)</label>
                  <textarea
                    value={currentTrackOverride.objectives.join("\n")}
                    onChange={(e) =>
                      updateTrackOverride({
                        objectives: e.target.value.split("\n").filter((s) => s.trim().length > 0),
                      })
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Guidelines (one per line)</label>
                  <textarea
                    value={currentTrackOverride.guidelines.join("\n")}
                    onChange={(e) =>
                      updateTrackOverride({
                        guidelines: e.target.value.split("\n").filter((s) => s.trim().length > 0),
                      })
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Rules &amp; Regulations (one per line)</label>
                  <textarea
                    value={currentTrackOverride.rulesAndRegulations.join("\n")}
                    onChange={(e) =>
                      updateTrackOverride({
                        rulesAndRegulations: e.target.value
                          .split("\n")
                          .filter((s) => s.trim().length > 0),
                      })
                    }
                  />
                </div>
                <div className="admin-field">
                  <ImageUploader
                    label="Track Logo Image"
                    value={currentTrackOverride.logoUrl}
                    onChange={(url) => updateTrackOverride({ logoUrl: url })}
                    onStatus={notify}
                  />
                </div>
                <div className="admin-field">
                  <ImageUploader
                    label="Track Page Banner Image"
                    value={currentTrackOverride.bannerUrl}
                    onChange={(url) => updateTrackOverride({ bannerUrl: url })}
                    onStatus={notify}
                  />
                </div>
              </div>

              <div style={{ marginTop: "18px" }}>
                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("tracks", content.tracks)}
                >
                  <Save size={15} />
                  <span>Save All Track Changes</span>
                </button>
              </div>
            </div>

            <div className="admin-card">
              <h2>Registration Form Settings</h2>
              <p className="admin-card-sub">
                Customize the headings, deadline notice, participation policy, and submit button text on the event registration page.
              </p>
              <div className="admin-form-grid">
                <div className="admin-field">
                  <label>Portal Kicker</label>
                  <input
                    type="text"
                    value={content.registration.kicker}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, kicker: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Heading</label>
                  <input
                    type="text"
                    value={content.registration.heading}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, heading: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Heading Accent</label>
                  <input
                    type="text"
                    value={content.registration.headingAccent}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, headingAccent: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Submit Button Label</label>
                  <input
                    type="text"
                    value={content.registration.submitLabel}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, submitLabel: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <label>Subheading</label>
                  <input
                    type="text"
                    value={content.registration.subheading}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, subheading: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Deadline Label</label>
                  <input
                    type="text"
                    value={content.registration.deadlineLabel}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, deadlineLabel: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field">
                  <label>Form Notice</label>
                  <input
                    type="text"
                    value={content.registration.notice}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, notice: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="admin-field admin-field-full">
                  <label>Participation Policy</label>
                  <textarea
                    value={content.registration.participationPolicy}
                    onChange={(e) =>
                      setContent((p) => ({
                        ...p,
                        registration: { ...p.registration, participationPolicy: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>
              <div style={{ marginTop: "18px" }}>
                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("registration", content.registration)}
                >
                  <Save size={15} />
                  <span>Save Registration Form Settings</span>
                </button>
              </div>
            </div>
          </>
        )}

        {isChiefAdmin && tab === "sections" && (
          <div className="admin-card">
            <div className="admin-subtabs">
              {(
                [
                  ["about", "About Section"],
                  ["experiences", "Experiences (Meeting of Minds)"],
                  ["timeline", "Event Timeline"],
                  ["people", "People & Lanyards"],
                  ["gallery", "Moments Gallery"],
                  ["footer", "Footer"],
                ] as Array<[SectionSubTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`admin-subtab${sectionTab === key ? " is-active" : ""}`}
                  onClick={() => setSectionTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {sectionTab === "about" && (
              <>
                <h2>About Section</h2>
                <div className="admin-form-grid">
                  <div className="admin-field">
                    <label>Label</label>
                    <input
                      type="text"
                      value={content.about.label}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, label: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Eyebrow</label>
                    <input
                      type="text"
                      value={content.about.eyebrow}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, eyebrow: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading</label>
                    <input
                      type="text"
                      value={content.about.heading}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, heading: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading Accent</label>
                    <input
                      type="text"
                      value={content.about.headingAccent}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          about: { ...p.about, headingAccent: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field admin-field-full">
                    <label>Lede Paragraph</label>
                    <textarea
                      value={content.about.lede}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, lede: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field admin-field-full">
                    <label>Body Paragraph 1</label>
                    <textarea
                      value={content.about.body1}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, body1: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field admin-field-full">
                    <label>Body Paragraph 2</label>
                    <textarea
                      value={content.about.body2}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, body2: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>CTA Text</label>
                    <input
                      type="text"
                      value={content.about.ctaText}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, ctaText: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Stamp Text</label>
                    <input
                      type="text"
                      value={content.about.stamp}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, about: { ...p.about, stamp: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field admin-field-full">
                    <ImageUploader
                      label="About Section Feature Image"
                      value={content.about.imageUrl}
                      onChange={(url) =>
                        setContent((p) => ({ ...p, about: { ...p.about, imageUrl: url } }))
                      }
                      onStatus={notify}
                    />
                  </div>
                </div>
                <div style={{ marginTop: "18px" }}>
                  <button
                    type="button"
                    className="admin-btn-primary"
                    disabled={saving}
                    onClick={() => saveSection("about", content.about)}
                  >
                    <Save size={15} />
                    <span>Save About Section</span>
                  </button>
                </div>
              </>
            )}

            {sectionTab === "experiences" && (
              <>
                <h2>Experiences — &ldquo;More Than a Meeting of Minds&rdquo;</h2>
                <div className="admin-form-grid" style={{ marginBottom: "18px" }}>
                  <div className="admin-field">
                    <label>Section Label</label>
                    <input
                      type="text"
                      value={content.experiences.label}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          experiences: { ...p.experiences, label: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading</label>
                    <input
                      type="text"
                      value={content.experiences.heading}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          experiences: { ...p.experiences, heading: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading Accent</label>
                    <input
                      type="text"
                      value={content.experiences.headingAccent}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          experiences: { ...p.experiences, headingAccent: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Intro</label>
                    <input
                      type="text"
                      value={content.experiences.intro}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          experiences: { ...p.experiences, intro: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>

                {content.experiences.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "14px",
                      border: "1px solid var(--line)",
                      borderRadius: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div className="admin-form-grid">
                      <div className="admin-field">
                        <label>Card Title</label>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              experiences: {
                                ...p.experiences,
                                items: p.experiences.items.map((it, i) =>
                                  i === idx ? { ...it, title: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field">
                        <label>Card Copy</label>
                        <input
                          type="text"
                          value={item.copy}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              experiences: {
                                ...p.experiences,
                                items: p.experiences.items.map((it, i) =>
                                  i === idx ? { ...it, copy: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field admin-field-full">
                        <ImageUploader
                          label={`Artwork for "${item.title}"`}
                          value={item.imageUrl}
                          onChange={(url) =>
                            setContent((p) => ({
                              ...p,
                              experiences: {
                                ...p.experiences,
                                items: p.experiences.items.map((it, i) =>
                                  i === idx ? { ...it, imageUrl: url } : it,
                                ),
                              },
                            }))
                          }
                          onStatus={notify}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("experiences", content.experiences)}
                >
                  <Save size={15} />
                  <span>Save Experiences Section</span>
                </button>
              </>
            )}

            {sectionTab === "timeline" && (
              <>
                <h2>Event Timeline &amp; Flow</h2>
                <div className="admin-form-grid" style={{ marginBottom: "18px" }}>
                  <div className="admin-field">
                    <label>Section Label</label>
                    <input
                      type="text"
                      value={content.timeline.label}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          timeline: { ...p.timeline, label: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading</label>
                    <input
                      type="text"
                      value={content.timeline.heading}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          timeline: { ...p.timeline, heading: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading Accent</label>
                    <input
                      type="text"
                      value={content.timeline.headingAccent}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          timeline: { ...p.timeline, headingAccent: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Intro</label>
                    <input
                      type="text"
                      value={content.timeline.intro}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          timeline: { ...p.timeline, intro: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>

                {content.timeline.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "14px",
                      border: "1px solid var(--line)",
                      borderRadius: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div className="admin-form-grid">
                      <div className="admin-field">
                        <label>Title</label>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              timeline: {
                                ...p.timeline,
                                items: p.timeline.items.map((it, i) =>
                                  i === idx ? { ...it, title: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field">
                        <label>Date Label</label>
                        <input
                          type="text"
                          value={item.dateLabel}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              timeline: {
                                ...p.timeline,
                                items: p.timeline.items.map((it, i) =>
                                  i === idx ? { ...it, dateLabel: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field admin-field-full">
                        <label>Summary</label>
                        <input
                          type="text"
                          value={item.summary}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              timeline: {
                                ...p.timeline,
                                items: p.timeline.items.map((it, i) =>
                                  i === idx ? { ...it, summary: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("timeline", content.timeline)}
                >
                  <Save size={15} />
                  <span>Save Timeline Section</span>
                </button>
              </>
            )}

            {sectionTab === "people" && (
              <>
                <h2>People &amp; Lanyards</h2>
                <div className="admin-form-grid" style={{ marginBottom: "18px" }}>
                  <div className="admin-field">
                    <label>Section Label</label>
                    <input
                      type="text"
                      value={content.people.label}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, people: { ...p.people, label: e.target.value } }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading</label>
                    <input
                      type="text"
                      value={content.people.heading}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          people: { ...p.people, heading: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading Accent</label>
                    <input
                      type="text"
                      value={content.people.headingAccent}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          people: { ...p.people, headingAccent: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Intro</label>
                    <input
                      type="text"
                      value={content.people.intro}
                      onChange={(e) =>
                        setContent((p) => ({ ...p, people: { ...p.people, intro: e.target.value } }))
                      }
                    />
                  </div>
                </div>

                {content.people.members.map((member, idx) => (
                  <div
                    key={member.id}
                    style={{
                      padding: "14px",
                      border: "1px solid var(--line)",
                      borderRadius: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div className="admin-form-grid">
                      <div className="admin-field">
                        <label>Name</label>
                        <input
                          type="text"
                          value={member.name}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              people: {
                                ...p.people,
                                members: p.people.members.map((m, i) =>
                                  i === idx ? { ...m, name: e.target.value } : m,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field">
                        <label>Role</label>
                        <input
                          type="text"
                          value={member.role}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              people: {
                                ...p.people,
                                members: p.people.members.map((m, i) =>
                                  i === idx ? { ...m, role: e.target.value } : m,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field admin-field-full">
                        <label>Bio</label>
                        <input
                          type="text"
                          value={member.bio}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              people: {
                                ...p.people,
                                members: p.people.members.map((m, i) =>
                                  i === idx ? { ...m, bio: e.target.value } : m,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field admin-field-full">
                        <ImageUploader
                          label={`Avatar for "${member.name}"`}
                          value={member.avatar}
                          onChange={(url) =>
                            setContent((p) => ({
                              ...p,
                              people: {
                                ...p.people,
                                members: p.people.members.map((m, i) =>
                                  i === idx ? { ...m, avatar: url } : m,
                                ),
                              },
                            }))
                          }
                          onStatus={notify}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("people", content.people)}
                >
                  <Save size={15} />
                  <span>Save People Section</span>
                </button>
              </>
            )}

            {sectionTab === "gallery" && (
              <>
                <h2>Moments Gallery</h2>
                <div className="admin-form-grid" style={{ marginBottom: "18px" }}>
                  <div className="admin-field">
                    <label>Section Label</label>
                    <input
                      type="text"
                      value={content.gallery.label}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          gallery: { ...p.gallery, label: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading</label>
                    <input
                      type="text"
                      value={content.gallery.heading}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          gallery: { ...p.gallery, heading: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Heading Accent</label>
                    <input
                      type="text"
                      value={content.gallery.headingAccent}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          gallery: { ...p.gallery, headingAccent: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Intro</label>
                    <input
                      type="text"
                      value={content.gallery.intro}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          gallery: { ...p.gallery, intro: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>

                {content.gallery.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "14px",
                      border: "1px solid var(--line)",
                      borderRadius: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div className="admin-form-grid">
                      <div className="admin-field">
                        <label>Caption Title</label>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setContent((p) => ({
                              ...p,
                              gallery: {
                                ...p.gallery,
                                items: p.gallery.items.map((it, i) =>
                                  i === idx ? { ...it, title: e.target.value } : it,
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="admin-field">
                        <ImageUploader
                          label={`Gallery Photo (${item.title})`}
                          value={item.imageUrl}
                          onChange={(url) =>
                            setContent((p) => ({
                              ...p,
                              gallery: {
                                ...p.gallery,
                                items: p.gallery.items.map((it, i) =>
                                  i === idx ? { ...it, imageUrl: url } : it,
                                ),
                              },
                            }))
                          }
                          onStatus={notify}
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  className="admin-btn-primary"
                  disabled={saving}
                  onClick={() => saveSection("gallery", content.gallery)}
                >
                  <Save size={15} />
                  <span>Save Moments Gallery</span>
                </button>
              </>
            )}

            {sectionTab === "footer" && (
              <>
                <h2>Footer</h2>
                <div className="admin-form-grid">
                  <div className="admin-field">
                    <label>Tagline</label>
                    <input
                      type="text"
                      value={content.footer.tagline}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          footer: { ...p.footer, tagline: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Origin Value</label>
                    <input
                      type="text"
                      value={content.footer.originValue}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          footer: { ...p.footer, originValue: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Stay Connected Copy</label>
                    <input
                      type="text"
                      value={content.footer.connectCopy}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          footer: { ...p.footer, connectCopy: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field">
                    <label>Say Hello Copy</label>
                    <input
                      type="text"
                      value={content.footer.contactCopy}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          footer: { ...p.footer, contactCopy: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div className="admin-field admin-field-full">
                    <label>Bottom Right Tag</label>
                    <input
                      type="text"
                      value={content.footer.bottomRight}
                      onChange={(e) =>
                        setContent((p) => ({
                          ...p,
                          footer: { ...p.footer, bottomRight: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>
                <div style={{ marginTop: "18px" }}>
                  <button
                    type="button"
                    className="admin-btn-primary"
                    disabled={saving}
                    onClick={() => saveSection("footer", content.footer)}
                  >
                    <Save size={15} />
                    <span>Save Footer</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        </main>
      </div>

      <CoordinatorSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        admin={admin}
        qrUrl={coordQrUrl}
        trackLabel={trackLabel}
        onUpdated={(next) => {
          setCurrentAdmin(next);
          notify("Coordinator profile updated.");
        }}
        onLogout={handleLogout}
      />
    </div>
  );
}
