"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  QrCode,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { AdminProfile } from "@/components/CoordinatorLoginModal";
import { buildPassHref } from "@/lib/pass-url";

type SettingsTab = "profile" | "pass" | "security";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CO";
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export default function CoordinatorSettingsModal({
  open,
  onClose,
  admin,
  qrUrl,
  trackLabel,
  onUpdated,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  admin: AdminProfile;
  qrUrl: string;
  trackLabel: string;
  onUpdated: (next: AdminProfile) => void;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [name, setName] = useState(admin.name);
  const [role, setRole] = useState(admin.role);
  const [email, setEmail] = useState(admin.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(admin.name);
    setRole(admin.role);
    setEmail(admin.email);
  }, [admin]);

  useEffect(() => {
    if (!open) return;
    setTab("profile");
    setStatus(null);
    setError(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrentPw(false);
    setShowNewPw(false);
    setCopiedId(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(admin.adminId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleProfileSave = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatus(null);
    if (name.trim().length < 2) {
      setError("Coordinator name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: name.trim(),
          role: role.trim(),
          email: email.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { admin?: AdminProfile; error?: string };
      if (!res.ok || !json.admin) {
        setError(json.error || "Unable to save coordinator profile.");
        return;
      }
      onUpdated(json.admin);
      setStatus("Coordinator profile updated.");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordSave = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatus(null);
    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Unable to update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setStatus("Coordinator password updated successfully.");
    } catch {
      setError("Network error while updating password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="coord-settings-backdrop"
          className="auth-backdrop"
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-label="Coordinator account settings"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <motion.div
            className="settings-modal"
            data-lenis-prevent
            onClick={(event) => event.stopPropagation()}
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration: 0.18 }}
          >
            <aside className="settings-rail">
              <div className="settings-rail-user">
                <span className="settings-avatar">{getInitials(admin.name)}</span>
                <div style={{ minWidth: 0 }}>
                  <strong>{admin.name}</strong>
                  <span>{admin.adminId}</span>
                </div>
              </div>

              <nav className="settings-nav" aria-label="Coordinator settings tabs">
                <button
                  type="button"
                  className={tab === "profile" ? "is-active" : ""}
                  onClick={() => {
                    setError(null);
                    setStatus(null);
                    setTab("profile");
                  }}
                >
                  <UserRound size={15} aria-hidden="true" />
                  <span>Profile</span>
                </button>
                <button
                  type="button"
                  className={tab === "pass" ? "is-active" : ""}
                  onClick={() => {
                    setError(null);
                    setStatus(null);
                    setTab("pass");
                  }}
                >
                  <QrCode size={15} aria-hidden="true" />
                  <span>Pass &amp; Scope</span>
                </button>
                <button
                  type="button"
                  className={tab === "security" ? "is-active" : ""}
                  onClick={() => {
                    setError(null);
                    setStatus(null);
                    setTab("security");
                  }}
                >
                  <KeyRound size={15} aria-hidden="true" />
                  <span>Security</span>
                </button>
              </nav>

              <button type="button" className="settings-logout-rail" onClick={onLogout}>
                <LogOut size={14} aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </aside>

            <div className="settings-content">
              <div className="settings-content-head">
                <div>
                  <h2>
                    {tab === "profile"
                      ? "Coordinator Profile"
                      : tab === "pass"
                        ? "Pass & Access Scope"
                        : "Security"}
                  </h2>
                  <p>
                    {tab === "profile"
                      ? "Update your coordinator details. Your Coordinator ID is permanent."
                      : tab === "pass"
                        ? "Your scannable coordinator credential and assigned track permissions."
                        : "Change your coordinator login password or sign out."}
                  </p>
                </div>
                <button
                  type="button"
                  className="settings-close"
                  aria-label="Close coordinator settings"
                  onClick={onClose}
                >
                  <X size={17} />
                </button>
              </div>

              {status && (
                <div className="settings-alert is-ok" role="status">
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{status}</span>
                </div>
              )}
              {error && (
                <div className="settings-alert is-err" role="alert">
                  <AlertCircle size={15} aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {tab === "profile" && (
                <form className="settings-form" onSubmit={handleProfileSave} noValidate>
                  <div className="settings-id-row">
                    <div>
                      <span className="settings-label">Coordinator ID</span>
                      <div className="settings-id-val">{admin.adminId}</div>
                      <small>Assigned scope: {trackLabel}</small>
                    </div>
                    <button type="button" className="settings-btn-outline" onClick={handleCopyId}>
                      {copiedId ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedId ? "Copied" : "Copy ID"}</span>
                    </button>
                  </div>

                  <div className="settings-grid">
                    <label className="settings-field">
                      <span>Full Name</span>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label className="settings-field">
                      <span>Designation / Role</span>
                      <input
                        type="text"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="settings-field">
                    <span>Email Address</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>

                  <div className="settings-footer">
                    <button type="button" className="settings-btn-outline" onClick={onClose}>
                      Cancel
                    </button>
                    <button type="submit" className="settings-btn-primary" disabled={saving}>
                      {saving ? <Loader2 size={14} className="auth-spin" /> : null}
                      <span>{saving ? "Saving..." : "Save Changes"}</span>
                    </button>
                  </div>
                </form>
              )}

              {tab === "pass" && (
                <div className="settings-passes">
                  <div className="settings-pass-row">
                    <div style={{ display: "flex", alignItems: "center", gap: "14px", minWidth: 0 }}>
                      {qrUrl && (
                        <img
                          src={qrUrl}
                          alt={`Coordinator QR pass for ${admin.adminId}`}
                          className="settings-qr"
                          style={{ width: "68px", height: "68px" }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <span className="settings-pass-tag">COORDINATOR CREDENTIAL</span>
                        <strong>{admin.name}</strong>
                        <small>
                          {admin.adminId} · {admin.role}
                        </small>
                      </div>
                    </div>
                    <Link
                      href={buildPassHref(admin.adminId, admin.passToken)}
                      className="settings-btn-outline"
                      onClick={onClose}
                    >
                      <span>Open Pass</span>
                      <ArrowUpRight size={13} />
                    </Link>
                  </div>

                  <div className="settings-pass-row">
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <ShieldCheck size={18} style={{ color: "var(--st-accent)", flexShrink: 0 }} aria-hidden="true" />
                      <div>
                        <span className="settings-pass-tag">ACCESS SCOPE</span>
                        <strong>{trackLabel}</strong>
                        <small>
                          {admin.assignedTrackId === "all" || !admin.assignedTrackId
                            ? "Full access to all registrations, QR attendance, coordinators, banners, tracks, and page sections."
                            : "Scoped access to QR attendance and registrations for your assigned track."}
                        </small>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "security" && (
                <form className="settings-form" onSubmit={handlePasswordSave} noValidate>
                  <label className="settings-field">
                    <span>Current Password</span>
                    <div className="auth-pw-wrap">
                      <input
                        type={showCurrentPw ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Enter current password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        className="auth-pw-toggle"
                        aria-label={showCurrentPw ? "Hide password" : "Show password"}
                        onClick={() => setShowCurrentPw((v) => !v)}
                      >
                        {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </label>

                  <div className="settings-grid">
                    <label className="settings-field">
                      <span>New Password</span>
                      <div className="auth-pw-wrap">
                        <input
                          type={showNewPw ? "text" : "password"}
                          autoComplete="new-password"
                          placeholder="At least 6 characters"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="auth-pw-toggle"
                          aria-label={showNewPw ? "Hide password" : "Show password"}
                          onClick={() => setShowNewPw((v) => !v)}
                        >
                          {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </label>
                    <label className="settings-field">
                      <span>Confirm New Password</span>
                      <input
                        type={showNewPw ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Re-enter new password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="settings-footer">
                    <button type="button" className="settings-btn-outline" onClick={onLogout}>
                      <LogOut size={14} aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                    <button type="submit" className="settings-btn-primary" disabled={saving}>
                      {saving ? <Loader2 size={14} className="auth-spin" /> : null}
                      <span>{saving ? "Updating..." : "Update Password"}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
