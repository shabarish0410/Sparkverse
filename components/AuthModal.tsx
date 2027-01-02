"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import QRCode from "qrcode";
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
  UserRound,
  X,
} from "lucide-react";
import { IDCardLanyard } from "@/components/ui/id-card-lanyard";
import FullscreenQrModal, { type FullscreenQrItem } from "@/components/FullscreenQrModal";
import { buildEventQrPayload, buildPassHref } from "@/lib/pass-url";

type MyRegistrationItem = {
  registrationId: string;
  trackId: string;
  trackTitle: string;
  participationType: string;
  teamSize: number;
  teamName: string | null;
  teamMembers: string | null;
  submittedAt: string;
  passToken?: string;
};

export type UserProfile = {
  userId: string;
  memberId: string;
  fullName: string;
  email: string;
  collegeName: string;
  department: string;
  yearOfStudy: string;
  studentId: string;
  mobileNumber: string;
  createdAt: string;
  passToken?: string;
};

type AuthMode = "register" | "login";
type SettingsTab = "profile" | "passes" | "security";

const SIGNUP_YEARS = [
  "First year",
  "Second year",
  "Third year",
  "Fourth year",
] as const;

const emptySignup = {
  fullName: "",
  email: "",
  password: "",
  mobileNumber: "",
  department: "",
  studentId: "",
  yearOfStudy: "",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SV";
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export default function AuthModal({
  open,
  onClose,
  user,
  onAuthenticated,
  onLoggedOut,
  initialMode = "register",
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onAuthenticated: (profile: UserProfile) => void;
  onLoggedOut: () => void;
  initialMode?: AuthMode;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("profile");
  const [signup, setSignup] = useState(emptySignup);
  const [loginId, setLoginId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [myRegs, setMyRegs] = useState<MyRegistrationItem[]>([]);
  const [taskQrMap, setTaskQrMap] = useState<Record<string, string>>({});
  const [expandedQr, setExpandedQr] = useState<FullscreenQrItem | null>(null);
  const [editStatus, setEditStatus] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: "",
    email: "",
    mobileNumber: "",
    department: "",
    studentId: "",
    yearOfStudy: "",
    collegeName: "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  useEffect(() => {
    if (!user) return;
    setEditForm({
      fullName: user.fullName,
      email: user.email,
      mobileNumber: user.mobileNumber || "",
      department: user.department,
      studentId: user.studentId,
      yearOfStudy: user.yearOfStudy,
      collegeName: user.collegeName || "",
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    });
  }, [user]);

  useEffect(() => {
    if (!open || !user) {
      setMyRegs([]);
      return;
    }
    let cancelled = false;
    const loadRegs = () => {
      fetch("/api/auth/my-registrations", { credentials: "same-origin", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { registrations: [] }))
        .then(async (data: { registrations?: MyRegistrationItem[] }) => {
          if (cancelled) return;
          const regs = data.registrations ?? [];
          setMyRegs(regs);
          const qrEntries: Record<string, string> = {};
          for (const reg of regs) {
            try {
              qrEntries[reg.registrationId] = await QRCode.toDataURL(
                buildEventQrPayload({
                  registrationId: reg.registrationId,
                  trackId: reg.trackId,
                  memberId: user?.memberId,
                }),
                {
                  width: 380,
                  margin: 3,
                  errorCorrectionLevel: "M",
                  color: { dark: "#0b1a2a", light: "#ffffff" },
                },
              );
            } catch {
              // ignore QR failure
            }
          }
          if (!cancelled) setTaskQrMap(qrEntries);
        })
        .catch(() => {});
    };
    loadRegs();
    window.addEventListener("sparkverse:reg-changed", loadRegs);
    return () => {
      cancelled = true;
      window.removeEventListener("sparkverse:reg-changed", loadRegs);
    };
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setSettingsTab("profile");
    setError(null);
    setEditStatus(null);
    setFieldErrors({});
    setShowSignupPw(false);
    setShowLoginPw(false);
    setShowCurrentPw(false);
    setShowNewPw(false);
    setCopiedId(false);
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key === "Backspace") {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        const editable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          Boolean(target?.isContentEditable);
        if (!editable) event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setFieldErrors({});
    setShowSignupPw(false);
    setShowLoginPw(false);
    if (next === "login" && !loginId && lastCreatedId) {
      setLoginId(lastCreatedId);
    }
  };

  const handleCopyMemberId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleProfileSave = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setEditStatus(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: editForm.fullName,
          email: editForm.email,
          mobileNumber: editForm.mobileNumber,
          department: editForm.department,
          studentId: editForm.studentId,
          yearOfStudy: editForm.yearOfStudy,
          collegeName: editForm.collegeName,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
      if (!response.ok || !data.user) {
        setError(data.error || "Unable to save profile changes.");
        return;
      }
      onAuthenticated(data.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: data.user }));
      setEditStatus("Changes saved.");
    } catch {
      setError("Network error while saving changes.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordSave = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setEditStatus(null);
    if (!editForm.currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (editForm.newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (editForm.newPassword !== editForm.confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          fullName: editForm.fullName,
          email: editForm.email,
          mobileNumber: editForm.mobileNumber,
          department: editForm.department,
          studentId: editForm.studentId,
          yearOfStudy: editForm.yearOfStudy,
          collegeName: editForm.collegeName,
          currentPassword: editForm.currentPassword,
          newPassword: editForm.newPassword,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
      if (!response.ok || !data.user) {
        setError(data.error || "Unable to update password.");
        return;
      }
      onAuthenticated(data.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: data.user }));
      setEditForm((p) => ({ ...p, currentPassword: "", newPassword: "", confirmPassword: "" }));
      setEditStatus("Password updated successfully.");
    } catch {
      setError("Network error while updating password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(signup),
      });
      const body = (await response.json().catch(() => ({}))) as {
        user?: UserProfile;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok || !body.user) {
        setFieldErrors(body.fieldErrors ?? {});
        setError(body.error || "Could not create your profile. Please check your details.");
        return;
      }

      setSignup(emptySignup);
      setLastCreatedId(body.user.memberId);
      setSettingsTab("profile");
      try {
        localStorage.setItem("sparkverse-last-member-id", body.user.memberId);
      } catch {
        // ignore storage errors
      }
      onAuthenticated(body.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: body.user }));
      onClose();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setFieldErrors({});

    const rawId = loginId.trim();
    const identifier = rawId.includes("@") ? rawId.toLowerCase() : rawId.toUpperCase();
    if (!identifier) {
      setFieldErrors({ memberId: "Please enter your Sparkverse ID or email address." });
      setError("Please enter your Sparkverse ID (e.g. SV27001) or email address.");
      return;
    }
    if (!loginPassword) {
      setFieldErrors({ password: "Please enter your password." });
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ memberId: identifier, password: loginPassword }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        user?: UserProfile;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok || !body.user) {
        setFieldErrors(body.fieldErrors ?? {});
        setError(body.error || "Invalid Sparkverse ID / email or password.");
        return;
      }

      setLoginId("");
      setLoginPassword("");
      try {
        localStorage.setItem("sparkverse-last-member-id", body.user.memberId);
      } catch {
        // ignore storage errors
      }
      onAuthenticated(body.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: body.user }));
      onClose();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      setEditStatus(null);
      onLoggedOut();
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: null }));
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const cleanPreviewId = loginId.trim()
    ? loginId.includes("@")
      ? "SV27---"
      : loginId.trim().toUpperCase()
    : "SV27---";

  const cardProps =
    mode === "register"
      ? {
          name: signup.fullName.trim() || "New Member",
          role: signup.department.trim() || "Create Profile",
          location: signup.studentId.trim() ? `Roll: ${signup.studentId.trim()}` : "Spark Innovation Centre",
          idNumber: "SV27---",
          validThru: signup.yearOfStudy || "MEMBER PASS",
          pillars: ["Profile", "Create", "Access"] as [string, string, string],
          site: "sparkverse / account",
        }
      : {
          name: loginId.trim() ? (loginId.includes("@") ? loginId.split("@")[0] : loginId.trim().toUpperCase()) : "Member Login",
          role: "Account Sign In",
          location: "Sparkverse Account",
          idNumber: cleanPreviewId,
          validThru: "MEMBER LOGIN",
          pillars: ["Sign In", "Access", "Profile"] as [string, string, string],
          site: "sparkverse / login",
        };

  return (
    <>
    <AnimatePresence>
      {open && (
        <motion.div
          key="auth-backdrop"
          className="auth-backdrop"
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-label={user ? "Account settings" : "Create profile or log in"}
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {user ? (
            /* Clean, minimal 21st.dev Vercel/Linear-style Account Settings Dialog */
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
                  <span className="settings-avatar">{getInitials(user.fullName)}</span>
                  <div style={{ minWidth: 0 }}>
                    <strong>{user.fullName}</strong>
                    <span>{user.memberId}</span>
                  </div>
                </div>

                <nav className="settings-nav" aria-label="Account settings tabs">
                  <button
                    type="button"
                    className={settingsTab === "profile" ? "is-active" : ""}
                    onClick={() => {
                      setError(null);
                      setEditStatus(null);
                      setSettingsTab("profile");
                    }}
                  >
                    <UserRound size={15} aria-hidden="true" />
                    <span>Profile</span>
                  </button>
                  <button
                    type="button"
                    className={settingsTab === "passes" ? "is-active" : ""}
                    onClick={() => {
                      setError(null);
                      setEditStatus(null);
                      setSettingsTab("passes");
                    }}
                  >
                    <QrCode size={15} aria-hidden="true" />
                    <span>Passes &amp; QRs</span>
                    <em className="settings-count">{myRegs.length}</em>
                  </button>
                  <button
                    type="button"
                    className={settingsTab === "security" ? "is-active" : ""}
                    onClick={() => {
                      setError(null);
                      setEditStatus(null);
                      setSettingsTab("security");
                    }}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    <span>Security</span>
                  </button>
                </nav>

                <button
                  type="button"
                  className="settings-logout-rail"
                  onClick={handleLogout}
                  disabled={submitting}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Log Out</span>
                </button>
              </aside>

              <div className="settings-content">
                <div className="settings-content-head">
                  <div>
                    <h2>
                      {settingsTab === "profile"
                        ? "Profile"
                        : settingsTab === "passes"
                          ? "Passes & QR Codes"
                          : "Security"}
                    </h2>
                    <p>
                      {settingsTab === "profile"
                        ? "Manage your student account details. Your Sparkverse ID is permanent."
                        : settingsTab === "passes"
                          ? "All active identity and track passes linked to your account."
                          : "Update your account password or sign out from this device."}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="settings-close"
                    aria-label="Close account settings"
                    onClick={onClose}
                  >
                    <X size={17} />
                  </button>
                </div>

                {editStatus && (
                  <div className="settings-alert is-ok" role="status">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{editStatus}</span>
                  </div>
                )}
                {error && (
                  <div className="settings-alert is-err" role="alert">
                    <AlertCircle size={15} aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {settingsTab === "profile" && (
                  <form className="settings-form" onSubmit={handleProfileSave} noValidate>
                    <div className="settings-id-row">
                      <div>
                        <span className="settings-label">Sparkverse ID</span>
                        <div className="settings-id-val">{user.memberId}</div>
                        <small>Permanent identifier used for login and event check-in.</small>
                      </div>
                      <button
                        type="button"
                        className="settings-btn-outline"
                        onClick={() => handleCopyMemberId(user.memberId)}
                      >
                        {copiedId ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedId ? "Copied" : "Copy ID"}</span>
                      </button>
                    </div>

                    <div className="settings-grid">
                      <label className="settings-field">
                        <span>Full Name</span>
                        <input
                          type="text"
                          value={editForm.fullName}
                          onChange={(e) => setEditForm((c) => ({ ...c, fullName: e.target.value }))}
                        />
                      </label>
                      <label className="settings-field">
                        <span>Email Address</span>
                        <input
                          type="email"
                          value={editForm.email}
                          onChange={(e) => setEditForm((c) => ({ ...c, email: e.target.value }))}
                        />
                      </label>
                      <label className="settings-field">
                        <span>Contact Number</span>
                        <input
                          type="tel"
                          value={editForm.mobileNumber}
                          onChange={(e) => setEditForm((c) => ({ ...c, mobileNumber: e.target.value }))}
                        />
                      </label>
                      <label className="settings-field">
                        <span>Department</span>
                        <input
                          type="text"
                          value={editForm.department}
                          onChange={(e) => setEditForm((c) => ({ ...c, department: e.target.value }))}
                        />
                      </label>
                      <label className="settings-field">
                        <span>Roll Number</span>
                        <input
                          type="text"
                          value={editForm.studentId}
                          onChange={(e) => setEditForm((c) => ({ ...c, studentId: e.target.value }))}
                        />
                      </label>
                      <label className="settings-field">
                        <span>Year of Study</span>
                        <select
                          value={editForm.yearOfStudy}
                          onChange={(e) => setEditForm((c) => ({ ...c, yearOfStudy: e.target.value }))}
                        >
                          {SIGNUP_YEARS.map((y) => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="settings-footer">
                      <button type="button" className="settings-btn-outline" onClick={onClose}>
                        Cancel
                      </button>
                      <button type="submit" className="settings-btn-primary" disabled={submitting}>
                        {submitting ? <Loader2 size={14} className="auth-spin" /> : null}
                        <span>{submitting ? "Saving..." : "Save Changes"}</span>
                      </button>
                    </div>
                  </form>
                )}

                {settingsTab === "passes" && (
                  <div className="settings-passes">
                    <div className="settings-pass-row">
                      <div>
                        <span className="settings-pass-tag">IDENTITY PASS</span>
                        <strong>{user.memberId}</strong>
                        <small>{user.fullName} · {user.department}</small>
                      </div>
                      <Link
                        href={buildPassHref(user.memberId, user.passToken)}
                        className="settings-btn-outline"
                        onClick={onClose}
                      >
                        <span>Open Pass</span>
                        <ArrowUpRight size={13} />
                      </Link>
                    </div>

                    {myRegs.length === 0 ? (
                      <div className="settings-empty">
                        No track passes yet. Register for any track from your portal to generate QR passes.
                      </div>
                    ) : (
                      myRegs.map((reg) => {
                        const isTeam = reg.participationType === "team";
                        const countText = isTeam
                          ? `Team (${Math.max(2, reg.teamSize)} participants${reg.teamName ? ` · ${reg.teamName}` : ""})`
                          : "Individual (1 participant)";
                        const openTrackFullscreen = () => {
                          if (!taskQrMap[reg.registrationId]) return;
                          setExpandedQr({
                            qrDataUrl: taskQrMap[reg.registrationId],
                            badge: "EVENT QR · COORDINATOR ONLY",
                            title: reg.trackTitle,
                            subtitle: `${user.fullName} · ${user.memberId}`,
                            code: reg.registrationId,
                            meta: `${countText}${reg.teamMembers ? ` • Members: ${reg.teamMembers}` : ""}`,
                            note: "Show this fullscreen QR to the assigned Track Coordinator. Google Lens cannot read event pass details.",
                            fileName: `Sparkverse_${reg.trackId}_${reg.registrationId}`,
                            coordinatorOnly: true,
                          });
                        };
                        return (
                          <div key={reg.registrationId} className="settings-pass-row">
                            <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                              {taskQrMap[reg.registrationId] && (
                                <button
                                  type="button"
                                  onClick={openTrackFullscreen}
                                  aria-label={`Open ${reg.trackTitle} Event QR fullscreen`}
                                  style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", flexShrink: 0 }}
                                >
                                  <img
                                    src={taskQrMap[reg.registrationId]}
                                    alt={`QR for ${reg.trackTitle}`}
                                    className="settings-qr"
                                  />
                                </button>
                              )}
                              <div style={{ minWidth: 0 }}>
                                <span className="settings-pass-tag">
                                  {isTeam ? `TEAM (${reg.teamSize})` : "INDIVIDUAL"} · EVENT QR
                                </span>
                                <strong>{reg.trackTitle}</strong>
                                <small>
                                  {reg.registrationId}
                                  {reg.teamName ? ` · Team: ${reg.teamName}` : ""}
                                </small>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="settings-btn-outline"
                              onClick={openTrackFullscreen}
                            >
                              <span>Fullscreen QR</span>
                              <ArrowUpRight size={13} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {settingsTab === "security" && (
                  <form className="settings-form" onSubmit={handlePasswordSave} noValidate>
                    <label className="settings-field">
                      <span>Current Password</span>
                      <div className="auth-pw-wrap">
                        <input
                          type={showCurrentPw ? "text" : "password"}
                          autoComplete="current-password"
                          placeholder="Enter current password"
                          value={editForm.currentPassword}
                          onChange={(e) => setEditForm((c) => ({ ...c, currentPassword: e.target.value }))}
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
                            value={editForm.newPassword}
                            onChange={(e) => setEditForm((c) => ({ ...c, newPassword: e.target.value }))}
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
                          value={editForm.confirmPassword}
                          onChange={(e) => setEditForm((c) => ({ ...c, confirmPassword: e.target.value }))}
                        />
                      </label>
                    </div>

                    <div className="settings-footer">
                      <button
                        type="button"
                        className="settings-btn-outline"
                        onClick={handleLogout}
                        disabled={submitting}
                      >
                        <LogOut size={14} aria-hidden="true" />
                        <span>Log Out</span>
                      </button>
                      <button type="submit" className="settings-btn-primary" disabled={submitting}>
                        {submitting ? <Loader2 size={14} className="auth-spin" /> : null}
                        <span>{submitting ? "Updating..." : "Update Password"}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          ) : (
            /* Logged-out Sign Up / Log In with live ID card lanyard */
            <div className="auth-layout" onClick={(event) => event.stopPropagation()}>
              <motion.div
                className="auth-panel"
                data-lenis-prevent
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.2 }}
              >
                <button
                  type="button"
                  className="auth-close"
                  aria-label="Close sign in dialog"
                  onClick={onClose}
                >
                  <X size={18} />
                </button>

                <div className="auth-head">
                  <span className="auth-kicker">SPARKVERSE ACCOUNT</span>
                  <h2>{mode === "register" ? "Create Student Profile" : "Sign In"}</h2>
                  <p>
                    {mode === "register"
                      ? "Create your account to receive your Sparkverse ID (starting with SV27001)."
                      : "Enter your Sparkverse ID (e.g. SV27001) or registered email address."}
                  </p>
                </div>

                <div className="auth-tabs" role="tablist" aria-label="Account options">
                  {(
                    [
                      ["register", "Create Profile"],
                      ["login", "Log In"],
                    ] as const
                  ).map(([id, label]) => {
                    const active = mode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={active ? "is-active" : ""}
                        onClick={() => switchMode(id)}
                      >
                        {active && (
                          <motion.span
                            layoutId="auth-mode-pill"
                            className="auth-tab-pill"
                            transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          />
                        )}
                        <span className="auth-tab-label">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {error && (
                  <div className="auth-error" role="alert">
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                {mode === "register" ? (
                  <form className="auth-form" onSubmit={handleSignup} noValidate>
                    <div className="auth-grid-2">
                      <label>
                        Full Name
                        <input
                          type="text"
                          autoComplete="name"
                          required
                          placeholder="Your full name"
                          value={signup.fullName}
                          onChange={(e) => setSignup((c) => ({ ...c, fullName: e.target.value }))}
                        />
                        {fieldErrors.fullName && <small className="auth-field-err">{fieldErrors.fullName}</small>}
                      </label>
                      <label>
                        Email Address
                        <input
                          type="email"
                          autoComplete="email"
                          required
                          placeholder="you@college.edu"
                          value={signup.email}
                          onChange={(e) => setSignup((c) => ({ ...c, email: e.target.value }))}
                        />
                        {fieldErrors.email && <small className="auth-field-err">{fieldErrors.email}</small>}
                      </label>
                      <label>
                        Password
                        <div className="auth-pw-wrap">
                          <input
                            type={showSignupPw ? "text" : "password"}
                            autoComplete="new-password"
                            required
                            placeholder="At least 6 characters"
                            value={signup.password}
                            onChange={(e) => setSignup((c) => ({ ...c, password: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="auth-pw-toggle"
                            aria-label={showSignupPw ? "Hide password" : "Show password"}
                            onClick={() => setShowSignupPw((v) => !v)}
                          >
                            {showSignupPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        {fieldErrors.password && <small className="auth-field-err">{fieldErrors.password}</small>}
                      </label>
                      <label>
                        Contact Number *
                        <input
                          type="tel"
                          autoComplete="tel"
                          required
                          placeholder="10-digit mobile number"
                          value={signup.mobileNumber}
                          onChange={(e) => setSignup((c) => ({ ...c, mobileNumber: e.target.value }))}
                        />
                        {fieldErrors.mobileNumber && <small className="auth-field-err">{fieldErrors.mobileNumber}</small>}
                      </label>
                      <label>
                        Department
                        <input
                          type="text"
                          required
                          placeholder="e.g. Computer Science"
                          value={signup.department}
                          onChange={(e) => setSignup((c) => ({ ...c, department: e.target.value }))}
                        />
                        {fieldErrors.department && <small className="auth-field-err">{fieldErrors.department}</small>}
                      </label>
                      <label>
                        Roll Number
                        <input
                          type="text"
                          required
                          placeholder="Enter your roll number"
                          value={signup.studentId}
                          onChange={(e) => setSignup((c) => ({ ...c, studentId: e.target.value }))}
                        />
                        {fieldErrors.studentId && <small className="auth-field-err">{fieldErrors.studentId}</small>}
                      </label>
                      <label>
                        Year of Study
                        <select
                          required
                          value={signup.yearOfStudy}
                          onChange={(e) => setSignup((c) => ({ ...c, yearOfStudy: e.target.value }))}
                        >
                          <option value="" disabled>Select year</option>
                          {SIGNUP_YEARS.map((y) => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                        {fieldErrors.yearOfStudy && <small className="auth-field-err">{fieldErrors.yearOfStudy}</small>}
                      </label>
                    </div>
                    <button type="submit" className="auth-btn-primary auth-submit" disabled={submitting}>
                      {submitting ? <Loader2 size={16} className="auth-spin" /> : null}
                      {submitting ? "Creating Profile..." : "Create Profile"}
                    </button>
                    <p className="auth-switch-hint">
                      Already have an account?{" "}
                      <button type="button" onClick={() => switchMode("login")}>
                        Log In
                      </button>
                    </p>
                  </form>
                ) : (
                  <form className="auth-form" onSubmit={handleLogin} noValidate>
                    <label>
                      Sparkverse ID or Email
                      <input
                        type="text"
                        autoComplete="username"
                        required
                        placeholder="SV27001 or you@college.edu"
                        value={loginId}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLoginId(val.includes("@") ? val : val.toUpperCase());
                        }}
                      />
                      {fieldErrors.memberId && <small className="auth-field-err">{fieldErrors.memberId}</small>}
                    </label>
                    <label>
                      Password
                      <div className="auth-pw-wrap">
                        <input
                          type={showLoginPw ? "text" : "password"}
                          autoComplete="current-password"
                          required
                          placeholder="Enter your password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          className="auth-pw-toggle"
                          aria-label={showLoginPw ? "Hide password" : "Show password"}
                          onClick={() => setShowLoginPw((v) => !v)}
                        >
                          {showLoginPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {fieldErrors.password && <small className="auth-field-err">{fieldErrors.password}</small>}
                    </label>
                    <button type="submit" className="auth-btn-primary auth-submit" disabled={submitting}>
                      {submitting ? <Loader2 size={16} className="auth-spin" /> : null}
                      {submitting ? "Logging In..." : "Log In"}
                    </button>
                    <p className="auth-switch-hint">
                      New to Sparkverse?{" "}
                      <button type="button" onClick={() => switchMode("register")}>
                        Create a profile
                      </button>
                    </p>
                  </form>
                )}
              </motion.div>

              <div className="auth-lanyard-slot">
                <IDCardLanyard
                  inline
                  name={cardProps.name}
                  role={cardProps.role}
                  brand="SPARKVERSE"
                  brandTagline="Spark Innovation Centre"
                  pillars={cardProps.pillars}
                  location={cardProps.location}
                  idNumber={cardProps.idNumber}
                  qrValue={`SPARKVERSE:PREVIEW:${cardProps.name}:${cardProps.idNumber}`}
                  validThru={cardProps.validThru}
                  site={cardProps.site}
                  anchorX="50%"
                  anchorY={6}
                  zIndex={10}
                />
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
    <FullscreenQrModal item={expandedQr} onClose={() => setExpandedQr(null)} />
    </>
  );
}
