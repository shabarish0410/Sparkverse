"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import QRCode from "qrcode";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Pencil,
  QrCode,
  Save,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from "lucide-react";
import { IDCardLanyard } from "@/components/ui/id-card-lanyard";

type MyRegistrationItem = {
  registrationId: string;
  trackId: string;
  trackTitle: string;
  participationType: string;
  teamSize: number;
  teamName: string | null;
  teamMembers: string | null;
  submittedAt: string;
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
};

type AuthMode = "register" | "login";
type ProfileTab = "overview" | "edit";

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
  const [profileTab, setProfileTab] = useState<ProfileTab>("overview");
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
  const [justCreated, setJustCreated] = useState(false);
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [myRegs, setMyRegs] = useState<MyRegistrationItem[]>([]);
  const [taskQrMap, setTaskQrMap] = useState<Record<string, string>>({});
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
              const origin = typeof window !== "undefined" ? window.location.origin : "";
              qrEntries[reg.registrationId] = await QRCode.toDataURL(
                `${origin}/pass/${encodeURIComponent(reg.registrationId)}`,
                {
                  width: 160,
                  margin: 1,
                  errorCorrectionLevel: "M",
                  color: { dark: "#071421", light: "#ffffff" },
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

  const jumpToSection = (sectionId: string) => {
    onClose();
    setTimeout(() => {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
  };

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setProfileTab("overview");
    setError(null);
    setEditStatus(null);
    setFieldErrors({});
    setShowSignupPw(false);
    setShowLoginPw(false);
    setShowCurrentPw(false);
    setShowNewPw(false);
    setJustCreated(false);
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
    setJustCreated(false);
    if (next === "login" && !loginId && lastCreatedId) {
      setLoginId(lastCreatedId);
    }
  };

  const handleCopyMemberId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Clipboard unavailable in restricted environments
    }
  };

  const handleProfileUpdate = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setEditStatus(null);
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(editForm),
      });
      const data = (await response.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
      if (!response.ok || !data.user) {
        setError(data.error || "Unable to update profile.");
        return;
      }
      onAuthenticated(data.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: data.user }));
      setEditForm((prev) => ({ ...prev, currentPassword: "", newPassword: "" }));
      setEditStatus("Profile saved and synced to your Sparkverse pass.");
      setProfileTab("overview");
    } catch {
      setError("Network error while updating profile. Please try again.");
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
      setJustCreated(true);
      setProfileTab("overview");
      try {
        localStorage.setItem("sparkverse-last-member-id", body.user.memberId);
      } catch {
        // ignore storage errors
      }
      onAuthenticated(body.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: body.user }));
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
      setJustCreated(false);
      try {
        localStorage.setItem("sparkverse-last-member-id", body.user.memberId);
      } catch {
        // ignore storage errors
      }
      onAuthenticated(body.user);
      window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: body.user }));
      setProfileTab("overview");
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
      setJustCreated(false);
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

  const cardProps = user
    ? {
        name: user.fullName,
        role: user.department || "Member Profile",
        location: user.studentId ? `Roll: ${user.studentId}` : "Sparkverse Member",
        idNumber: user.memberId || "SV27001",
        validThru: user.yearOfStudy || "VERIFIED",
        pillars: ["Profile", "Account", "Member"] as [string, string, string],
        site: "sparkverse / account",
      }
    : mode === "register"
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
    <AnimatePresence>
      {open && (
        <motion.div
          key="auth-backdrop"
          className="auth-backdrop"
          data-lenis-prevent
          role="dialog"
          aria-modal="true"
          aria-label={user ? "Your Sparkverse profile" : "Create profile or log in"}
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="auth-layout" onClick={(event) => event.stopPropagation()}>
            <motion.div
              className="auth-panel border-beam-card"
              data-lenis-prevent
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                type="button"
                className="auth-close"
                aria-label="Close profile dialog"
                onClick={onClose}
              >
                <X size={18} />
              </button>

              {user ? (
                <div className="auth-profile">
                  <div className="auth-profile-head">
                    <span className="auth-avatar" aria-hidden="true">
                      <span className="auth-avatar-initials">{getInitials(user.fullName)}</span>
                    </span>
                    <div className="auth-profile-id-meta">
                      <span className="auth-kicker">
                        <ShieldCheck size={12} aria-hidden="true" />
                        {justCreated ? "PROFILE CREATED & VERIFIED" : "VERIFIED STUDENT PROFILE"}
                      </span>
                      <h2>{user.fullName}</h2>
                      <p>{user.email}</p>
                    </div>
                  </div>

                  {/* 21st.dev-style Bento KPI Strip */}
                  <div className="auth-bento-grid">
                    <div className="auth-bento-tile auth-bento-tile-id">
                      <span>SPARKVERSE ID</span>
                      <div className="auth-bento-id-row">
                        <strong>{user.memberId}</strong>
                        <button
                          type="button"
                          className="auth-copy-btn"
                          onClick={() => handleCopyMemberId(user.memberId)}
                        >
                          {copiedId ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    </div>
                    <div className="auth-bento-tile">
                      <span>REGISTERED TASKS</span>
                      <strong>{myRegs.length}</strong>
                    </div>
                    <div className="auth-bento-tile">
                      <span>YEAR OF STUDY</span>
                      <strong className="auth-bento-compact">{user.yearOfStudy || "—"}</strong>
                    </div>
                  </div>

                  {/* Animated Profile View Switcher */}
                  <div className="auth-tabs" role="tablist" aria-label="Profile views">
                    {(
                      [
                        ["overview", "Overview & Passes", QrCode],
                        ["edit", "Edit Profile & Password", Pencil],
                      ] as const
                    ).map(([id, label, Icon]) => {
                      const active = profileTab === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={active ? "is-active" : ""}
                          onClick={() => {
                            setError(null);
                            setProfileTab(id);
                          }}
                        >
                          {active && (
                            <motion.span
                              layoutId="profile-tab-pill"
                              className="auth-tab-pill"
                              transition={{ type: "spring", stiffness: 420, damping: 34 }}
                            />
                          )}
                          <span className="auth-tab-label">
                            <Icon size={13} aria-hidden="true" />
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {editStatus && (
                    <div className="auth-success" role="status">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>{editStatus}</span>
                    </div>
                  )}

                  {error && profileTab === "edit" && (
                    <div className="auth-error" role="alert">
                      <AlertCircle size={16} aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <AnimatePresence mode="wait">
                    {profileTab === "edit" ? (
                      <motion.form
                        key="profile-edit"
                        className="auth-form"
                        onSubmit={handleProfileUpdate}
                        noValidate
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                      >
                        <div className="auth-readonly-note">
                          <ShieldCheck size={14} aria-hidden="true" />
                          <span>
                            Sparkverse ID <strong>{user.memberId}</strong> is locked and cannot be changed.
                          </span>
                        </div>
                        <div className="auth-grid-2">
                          <label>
                            Full Name
                            <input
                              type="text"
                              required
                              value={editForm.fullName}
                              onChange={(e) => setEditForm((c) => ({ ...c, fullName: e.target.value }))}
                            />
                          </label>
                          <label>
                            Email Address
                            <input
                              type="email"
                              required
                              value={editForm.email}
                              onChange={(e) => setEditForm((c) => ({ ...c, email: e.target.value }))}
                            />
                          </label>
                          <label>
                            Contact Number
                            <input
                              type="tel"
                              required
                              value={editForm.mobileNumber}
                              onChange={(e) => setEditForm((c) => ({ ...c, mobileNumber: e.target.value }))}
                            />
                          </label>
                          <label>
                            Department
                            <input
                              type="text"
                              required
                              value={editForm.department}
                              onChange={(e) => setEditForm((c) => ({ ...c, department: e.target.value }))}
                            />
                          </label>
                          <label>
                            Roll Number
                            <input
                              type="text"
                              required
                              value={editForm.studentId}
                              onChange={(e) => setEditForm((c) => ({ ...c, studentId: e.target.value }))}
                            />
                          </label>
                          <label>
                            Year of Study
                            <select
                              required
                              value={editForm.yearOfStudy}
                              onChange={(e) => setEditForm((c) => ({ ...c, yearOfStudy: e.target.value }))}
                            >
                              {SIGNUP_YEARS.map((y) => (
                                <option key={y} value={y}>{y}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Current Password
                            <div className="auth-pw-wrap">
                              <input
                                type={showCurrentPw ? "text" : "password"}
                                autoComplete="current-password"
                                placeholder="Only if changing password"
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
                          <label>
                            New Password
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
                        </div>
                        <button type="submit" className="auth-btn-primary auth-submit" disabled={submitting}>
                          {submitting ? <Loader2 size={15} className="auth-spin" /> : <Save size={15} />}
                          <span>{submitting ? "Saving..." : "Save Profile & Password"}</span>
                        </button>
                      </motion.form>
                    ) : (
                      <motion.div
                        key="profile-overview"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                      >
                        <dl className="auth-profile-details">
                          <div>
                            <dt>Department</dt>
                            <dd>{user.department}</dd>
                          </div>
                          <div>
                            <dt>Roll Number</dt>
                            <dd>{user.studentId}</dd>
                          </div>
                          <div>
                            <dt>Contact Number</dt>
                            <dd>{user.mobileNumber || "—"}</dd>
                          </div>
                          <div>
                            <dt>Email Address</dt>
                            <dd>{user.email}</dd>
                          </div>
                          {user.collegeName && (
                            <div>
                              <dt>College / Institution</dt>
                              <dd>{user.collegeName}</dd>
                            </div>
                          )}
                        </dl>

                        <div className="auth-tasks-box">
                          <div className="auth-tasks-head">
                            <strong>Registered Events &amp; Task QRs ({myRegs.length})</strong>
                            <Link
                              href={`/pass/${encodeURIComponent(user.memberId)}`}
                              className="auth-pass-link"
                              onClick={onClose}
                            >
                              <span>Open Live Pass</span>
                              <ArrowUpRight size={13} />
                            </Link>
                          </div>

                          {myRegs.length === 0 ? (
                            <p className="auth-tasks-empty">
                              No track tasks registered yet. Choose your track below to register and generate your scannable task QR.
                            </p>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                              {myRegs.map((reg) => (
                                <div key={reg.registrationId} className="auth-task-card">
                                  <div style={{ minWidth: 0 }}>
                                    <strong className="auth-task-title">{reg.trackTitle}</strong>
                                    <span className="auth-task-id">
                                      {user.memberId} · {reg.registrationId}
                                    </span>
                                    <span className="auth-task-mode">
                                      {reg.participationType === "team"
                                        ? `Team (${reg.teamSize} members${reg.teamName ? ` · ${reg.teamName}` : ""})`
                                        : "Individual (1 participant)"}
                                    </span>
                                    {reg.teamMembers && (
                                      <span className="auth-task-mode">
                                        Teammates: {reg.teamMembers}
                                      </span>
                                    )}
                                    <Link
                                      href={`/pass/${encodeURIComponent(reg.registrationId)}`}
                                      className="auth-pass-link"
                                      style={{ marginTop: "6px", display: "inline-flex" }}
                                      onClick={onClose}
                                    >
                                      <span>View Scannable Pass</span>
                                      <ArrowUpRight size={12} />
                                    </Link>
                                  </div>
                                  {taskQrMap[reg.registrationId] && (
                                    <img
                                      src={taskQrMap[reg.registrationId]}
                                      alt={`Task QR for ${reg.trackTitle}`}
                                      className="auth-task-qr"
                                    />
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="auth-quick-jumps">
                    <button
                      type="button"
                      className="auth-btn-secondary"
                      onClick={() => jumpToSection("about")}
                    >
                      <Sparkles size={14} />
                      <span>Movement Behind Ideas</span>
                      <ArrowRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="auth-btn-primary"
                      onClick={() => jumpToSection("tracks")}
                    >
                      <Compass size={14} />
                      <span>Choose Your Track</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>

                  <div className="auth-profile-actions">
                    <button
                      type="button"
                      className="auth-btn-secondary"
                      onClick={handleLogout}
                      disabled={submitting}
                    >
                      {submitting ? <Loader2 size={15} className="auth-spin" /> : <LogOut size={15} />}
                      Log Out
                    </button>
                    <button type="button" className="auth-btn-primary" onClick={onClose}>
                      Continue to Website
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="auth-head">
                    <span className="auth-kicker">
                      <UserRound size={12} aria-hidden="true" />
                      SPARKVERSE STUDENT PORTAL
                    </span>
                    <h2>{mode === "register" ? "Create Your Profile" : "Welcome Back"}</h2>
                    <p>
                      {mode === "register"
                        ? "Get your unique Sparkverse ID (starting with SV27001) and live QR pass."
                        : "Sign in with your Sparkverse ID (e.g. SV27001) or registered email address."}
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

                  <AnimatePresence mode="wait">
                    {mode === "register" ? (
                      <motion.form
                        key="form-register"
                        className="auth-form"
                        onSubmit={handleSignup}
                        noValidate
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                      >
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
                          Already have a Sparkverse ID?{" "}
                          <button type="button" onClick={() => switchMode("login")}>
                            Log In
                          </button>
                        </p>
                      </motion.form>
                    ) : (
                      <motion.form
                        key="form-login"
                        className="auth-form"
                        onSubmit={handleLogin}
                        noValidate
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18 }}
                      >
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
                      </motion.form>
                    )}
                  </AnimatePresence>
                </div>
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
                qrValue={
                  user
                    ? `${typeof window !== "undefined" ? window.location.origin : ""}/pass/${encodeURIComponent(user.memberId)}`
                    : `SPARKVERSE:PREVIEW:${cardProps.name}:${cardProps.idNumber}`
                }
                validThru={cardProps.validThru}
                site={cardProps.site}
                anchorX="50%"
                anchorY={6}
                zIndex={10}
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
