"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Compass,
  Info,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  QrCode,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { UserProfile } from "@/components/AuthModal";
import FullscreenQrModal, { type FullscreenQrItem } from "@/components/FullscreenQrModal";
import QuickTrackRegisterButton from "@/components/QuickTrackRegisterButton";
import ThemeToggle from "@/components/ThemeToggle";
import { tracks } from "@/data/tracks";
import { mergeTrackWithOverride, type SiteContent } from "@/lib/cms";
import { buildEventQrPayload, buildPassHref, buildPublicPassUrl } from "@/lib/pass-url";

type HubSection = "tracks" | "events" | "timeline" | "about" | "achievements";

type RegistrationItem = {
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

const NAV_ITEMS: Array<{ id: HubSection; label: string; Icon: typeof Compass }> = [
  { id: "tracks", label: "Tracks", Icon: Compass },
  { id: "events", label: "Events", Icon: LayoutGrid },
  { id: "timeline", label: "Timeline & Deadlines", Icon: CalendarDays },
  { id: "about", label: "What is Sparkverse", Icon: Info },
  { id: "achievements", label: "Achievements", Icon: Award },
];

export default function StudentHub({
  user,
  content,
  onOpenProfile,
  onLoggedOut,
}: {
  user: UserProfile;
  content: SiteContent;
  onOpenProfile: () => void;
  onLoggedOut: () => void;
}) {
  const [activeSection, setActiveSection] = useState<HubSection>("tracks");
  const [regs, setRegs] = useState<RegistrationItem[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [personalQr, setPersonalQr] = useState("");
  const [mobilePassesOpen, setMobilePassesOpen] = useState(false);
  const [expandedQr, setExpandedQr] = useState<FullscreenQrItem | null>(null);

  const resolvedTracks = tracks.map((track) => {
    const override = content.tracks.items.find((item) => item.id === track.id);
    return mergeTrackWithOverride(track, override);
  });

  const registeredTrackIds = new Set(regs.map((r) => r.trackId));

  useEffect(() => {
    QRCode.toDataURL(buildPublicPassUrl(user.memberId, user.passToken), {
      width: 420,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0b1a2a", light: "#ffffff" },
    })
      .then((url) => setPersonalQr(url))
      .catch(() => {});
  }, [user.memberId, user.passToken]);

  useEffect(() => {
    let cancelled = false;
    const loadRegs = () => {
      fetch("/api/auth/my-registrations", { credentials: "same-origin", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { registrations: [] }))
        .then(async (data: { registrations?: RegistrationItem[] }) => {
          if (cancelled) return;
          const items = data.registrations ?? [];
          setRegs(items);
          const map: Record<string, string> = {};
          for (const reg of items) {
            try {
              map[reg.registrationId] = await QRCode.toDataURL(
                buildEventQrPayload({
                  registrationId: reg.registrationId,
                  trackId: reg.trackId,
                  memberId: user.memberId,
                }),
                {
                  width: 420,
                  margin: 2,
                  errorCorrectionLevel: "H",
                  color: { dark: "#0b1a2a", light: "#ffffff" },
                },
              );
            } catch {
              // ignore QR error
            }
          }
          if (!cancelled) setQrMap(map);
        })
        .catch(() => {});
    };

    loadRegs();
    window.addEventListener("sparkverse:reg-changed", loadRegs);
    return () => {
      cancelled = true;
      window.removeEventListener("sparkverse:reg-changed", loadRegs);
    };
  }, [user]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    window.dispatchEvent(new CustomEvent("sparkverse:auth-changed", { detail: null }));
    onLoggedOut();
  };

  const passSidebarContent = (
    <>
      <div className="hub-side-head">
        <div className="hub-side-title">
          <QrCode size={15} aria-hidden="true" />
          <span>My Track Passes</span>
        </div>
        <span className="hub-side-count">{regs.length}</span>
      </div>

      {/* Student Identity Pass */}
      <div className="hub-pass-card hub-pass-card-primary">
        <div className="hub-pass-card-top">
          <div>
            <span className="hub-pass-eyebrow">PROFILE QR · GOOGLE LENS</span>
            <strong className="hub-pass-id">{user.memberId}</strong>
            <span className="hub-pass-sub">{user.fullName}</span>
          </div>
          {personalQr && (
            <button
              type="button"
              onClick={() =>
                setExpandedQr({
                  qrDataUrl: personalQr,
                  badge: "PROFILE QR · GOOGLE LENS",
                  title: user.fullName,
                  subtitle: `${user.department} · ${user.yearOfStudy}`,
                  code: user.memberId,
                  note: "Scan with Google Lens to view profile only. Track Event QRs are coordinator-only.",
                  fileName: `Sparkverse_${user.memberId}`,
                })
              }
              aria-label="Open profile QR fullscreen"
              style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer" }}
            >
              <img src={personalQr} alt={`QR pass for ${user.memberId}`} className="hub-pass-qr" />
            </button>
          )}
        </div>
        <div className="hub-pass-card-foot">
          <span>Tap QR for fullscreen</span>
          <Link href={buildPassHref(user.memberId, user.passToken)} className="hub-pass-link">
            Open <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      <div className="hub-side-divider">
        <span>REGISTERED TRACKS ({regs.length})</span>
      </div>

      {regs.length === 0 ? (
        <div className="hub-pass-empty">
          <p>No track passes yet. Register for any track to get your scannable QR pass here.</p>
          <button
            type="button"
            className="hub-btn-ghost hub-btn-sm"
            onClick={() => {
              setActiveSection("tracks");
              setMobilePassesOpen(false);
            }}
          >
            Browse Tracks <ArrowRight size={13} />
          </button>
        </div>
      ) : (
        <div className="hub-pass-list">
          {regs.map((reg) => {
            const isTeam = reg.participationType === "team";
            const countText = isTeam
              ? `Team (${Math.max(2, reg.teamSize)} participants${reg.teamName ? ` · ${reg.teamName}` : ""})`
              : "Individual (1 participant)";
            const openTrackQr = () => {
              if (!qrMap[reg.registrationId]) return;
              setMobilePassesOpen(false);
              setExpandedQr({
                qrDataUrl: qrMap[reg.registrationId],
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
              <div key={reg.registrationId} className="hub-pass-card">
                <div className="hub-pass-card-top">
                  <div style={{ minWidth: 0 }}>
                    <span className="hub-pass-eyebrow">
                      {isTeam ? `TEAM (${reg.teamSize})` : "INDIVIDUAL"} · EVENT QR
                    </span>
                    <strong className="hub-pass-track">{reg.trackTitle}</strong>
                    <span className="hub-pass-code">{reg.registrationId}</span>
                  </div>
                  {qrMap[reg.registrationId] && (
                    <button
                      type="button"
                      onClick={openTrackQr}
                      aria-label={`Open ${reg.trackTitle} Event QR fullscreen`}
                      style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer" }}
                    >
                      <img
                        src={qrMap[reg.registrationId]}
                        alt={`QR for ${reg.trackTitle}`}
                        className="hub-pass-qr"
                      />
                    </button>
                  )}
                </div>
                {reg.teamName && (
                  <div className="hub-pass-team">Team: {reg.teamName}</div>
                )}
                <div className="hub-pass-card-foot">
                  <span className="hub-pass-verified">
                    <CheckCircle2 size={12} aria-hidden="true" /> Coordinator-only
                  </span>
                  <button
                    type="button"
                    onClick={openTrackQr}
                    className="hub-pass-link"
                    style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0 }}
                  >
                    Fullscreen QR <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="hub-side-note">
        You can register for multiple tracks using the same email address.
      </div>
    </>
  );

  return (
    <div className="hub-shell">
      {/* Top Bar */}
      <header className="hub-topbar">
        <div className="hub-topbar-inner">
          <div className="hub-topbar-left">
            <a
              href="#hub-top"
              onClick={(e) => {
                e.preventDefault();
                setActiveSection("tracks");
              }}
              className="wordmark"
              aria-label="Sparkverse Student Hub"
            >
              <span className="brand-mark" aria-hidden="true">
                <img
                  src="/sparkverse-mark.png"
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
                />
              </span>
              <span className="wordmark-text">
                SPARK<span>VERSE</span>
              </span>
            </a>
            <span className="hub-portal-pill">Student Portal</span>
          </div>

          <div className="hub-topbar-actions">
            <button
              type="button"
              className="hub-mobile-pass-btn"
              onClick={() => setMobilePassesOpen(true)}
            >
              <QrCode size={14} aria-hidden="true" />
              <span>Passes ({regs.length})</span>
            </button>
            <ThemeToggle />
            <button type="button" className="hub-btn-ghost" onClick={onOpenProfile}>
              <UserRound size={14} aria-hidden="true" />
              <span>{user.fullName.split(" ")[0]}</span>
              <span className="hub-id-chip">{user.memberId}</span>
            </button>
            <button
              type="button"
              className="hub-btn-icon"
              aria-label="Log out"
              title="Log out"
              onClick={handleLogout}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-column Workspace: Persistent Pass Sidebar + Focused Content */}
      <div className="hub-layout" id="hub-top">
        {/* Desktop Persistent Sidebar */}
        <aside className="hub-sidebar" aria-label="My registered track passes">
          {passSidebarContent}
        </aside>

        {/* Mobile Passes Drawer */}
        {mobilePassesOpen && (
          <div
            className="hub-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="My track passes"
            onClick={() => setMobilePassesOpen(false)}
          >
            <div className="hub-drawer" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="hub-drawer-close"
                aria-label="Close passes sidebar"
                onClick={() => setMobilePassesOpen(false)}
              >
                <X size={18} />
              </button>
              {passSidebarContent}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="hub-main">
          {/* Compact Greeting Header */}
          <div className="hub-welcome">
            <div>
              <h1>{user.fullName}</h1>
              <p>
                <span>{user.memberId}</span> · {user.department} · {user.yearOfStudy}
              </p>
            </div>
            <div className="hub-welcome-stats">
              <div className="hub-stat-box">
                <strong>{regs.length}</strong>
                <span>Registered Tracks</span>
              </div>
              <div className="hub-stat-box">
                <strong>{resolvedTracks.length}</strong>
                <span>Open Tracks</span>
              </div>
              <div className="hub-stat-box">
                <strong>{content.timeline.items.length}</strong>
                <span>Milestones</span>
              </div>
            </div>
          </div>

          {/* Focused Section Navigation Tabs */}
          <nav className="hub-nav" aria-label="Student hub sections">
            {NAV_ITEMS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`hub-nav-btn${activeSection === id ? " is-active" : ""}`}
                onClick={() => setActiveSection(id)}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          {/* SECTION 1: TRACKS */}
          {activeSection === "tracks" && (
            <section className="hub-section" aria-labelledby="hub-tracks-title">
              <div className="hub-section-head">
                <div>
                  <h2 id="hub-tracks-title">Competition Tracks</h2>
                  <p>
                    Explore guidelines and register for one or multiple tracks using your same email address. Your QR passes appear automatically in the sidebar.
                  </p>
                </div>
              </div>

              <div className="hub-tracks-grid">
                {resolvedTracks.map((track) => {
                  const Icon = track.icon;
                  const isRegistered = registeredTrackIds.has(track.id);
                  return (
                    <article key={track.id} className={`hub-card hub-track-card${isRegistered ? " is-registered" : ""}`}>
                      <div className="hub-track-head">
                        <div className="hub-track-thumb">
                          {track.logo ? (
                            <img src={track.logo} alt="" />
                          ) : (
                            <Icon size={20} strokeWidth={1.7} />
                          )}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span className="hub-eyebrow">{track.label}</span>
                          <h3>{track.title}</h3>
                        </div>
                        {isRegistered && (
                          <span className="hub-badge-ok">
                            <CheckCircle2 size={12} aria-hidden="true" /> Registered
                          </span>
                        )}
                      </div>
                      <p className="hub-card-copy">{track.description}</p>
                      <div className="hub-track-meta">
                        <span>{track.teamPolicy}</span>
                      </div>
                      <div className="hub-track-actions">
                        <Link href={`/tracks/${track.id}`} className="hub-btn-ghost">
                          Explore <ArrowUpRight size={14} aria-hidden="true" />
                        </Link>
                        {isRegistered ? (
                          (() => {
                            const matched = regs.find((r) => r.trackId === track.id);
                            if (matched && qrMap[matched.registrationId]) {
                              const isTeam = matched.participationType === "team";
                              const countText = isTeam
                                ? `Team (${Math.max(2, matched.teamSize)} participants${matched.teamName ? ` · ${matched.teamName}` : ""})`
                                : "Individual (1 participant)";
                              return (
                                <button
                                  type="button"
                                  className="hub-btn-secondary"
                                  onClick={() =>
                                    setExpandedQr({
                                      qrDataUrl: qrMap[matched.registrationId],
                                      badge: "EVENT QR · COORDINATOR ONLY",
                                      title: matched.trackTitle,
                                      subtitle: `${user.fullName} · ${user.memberId}`,
                                      code: matched.registrationId,
                                      meta: `${countText}${matched.teamMembers ? ` • Members: ${matched.teamMembers}` : ""}`,
                                      note: "Show this fullscreen QR to the assigned Track Coordinator. Google Lens cannot read event pass details.",
                                      fileName: `Sparkverse_${matched.trackId}_${matched.registrationId}`,
                                      coordinatorOnly: true,
                                    })
                                  }
                                >
                                  Show Event QR <ArrowUpRight size={14} aria-hidden="true" />
                                </button>
                              );
                            }
                            return (
                              <Link
                                href={buildPassHref(user.memberId, user.passToken)}
                                className="hub-btn-secondary"
                              >
                                View QR Pass <ArrowUpRight size={14} aria-hidden="true" />
                              </Link>
                            );
                          })()
                        ) : (
                          <QuickTrackRegisterButton
                            trackId={track.id}
                            trackTitle={track.title}
                            initialUser={user}
                            className="hub-btn-primary"
                          >
                            Register <ArrowRight size={14} aria-hidden="true" />
                          </QuickTrackRegisterButton>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION 2: EVENTS & EXPERIENCES */}
          {activeSection === "events" && (
            <section className="hub-section" aria-labelledby="hub-events-title">
              <div className="hub-section-head">
                <div>
                  <h2 id="hub-events-title">Events &amp; Experiences</h2>
                  <p>{content.experiences.intro}</p>
                </div>
              </div>
              <div className="hub-events-grid">
                {content.experiences.items.map((item) => (
                  <article key={item.id} className="hub-card hub-event-card">
                    {item.imageUrl && (
                      <div className="hub-event-img-wrap">
                        <img src={item.imageUrl} alt={item.title} />
                      </div>
                    )}
                    <div className="hub-event-body">
                      <h3>{item.title}</h3>
                      <p>{item.copy}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* SECTION 3: TIMELINE & DEADLINES */}
          {activeSection === "timeline" && (
            <section className="hub-section" aria-labelledby="hub-timeline-title">
              <div className="hub-section-head">
                <div>
                  <h2 id="hub-timeline-title">Timeline &amp; Deadlines</h2>
                  <p>{content.timeline.intro}</p>
                </div>
              </div>

              <div className="hub-deadlines-bar">
                <div className="hub-deadline-item">
                  <CalendarDays size={16} aria-hidden="true" />
                  <div>
                    <span>EVENT DATE</span>
                    <strong>To be announced</strong>
                  </div>
                </div>
                <div className="hub-deadline-item">
                  <Clock3 size={16} aria-hidden="true" />
                  <div>
                    <span>REGISTRATION DEADLINE</span>
                    <strong>To be announced</strong>
                  </div>
                </div>
                <div className="hub-deadline-item">
                  <MapPin size={16} aria-hidden="true" />
                  <div>
                    <span>VENUE</span>
                    <strong>To be announced</strong>
                  </div>
                </div>
                <div className="hub-deadline-item">
                  <ShieldCheck size={16} aria-hidden="true" />
                  <div>
                    <span>MULTI-TRACK POLICY</span>
                    <strong>Multiple tracks allowed</strong>
                  </div>
                </div>
              </div>

              <ol className="hub-timeline-list">
                {content.timeline.items.map((item, idx) => (
                  <li key={item.id} className="hub-timeline-item">
                    <span className="hub-timeline-dot" aria-hidden="true">
                      {idx + 1}
                    </span>
                    <div className="hub-card hub-timeline-card">
                      <div className="hub-timeline-top">
                        <h3>{item.title}</h3>
                        <span className="hub-date-pill">{item.dateLabel}</span>
                      </div>
                      <p>{item.summary}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* SECTION 4: WHAT IS SPARKVERSE */}
          {activeSection === "about" && (
            <section className="hub-section" aria-labelledby="hub-about-title">
              <div className="hub-section-head">
                <div>
                  <h2 id="hub-about-title">
                    {content.about.heading} {content.about.headingAccent}
                  </h2>
                  <p>{content.about.eyebrow}</p>
                </div>
              </div>

              <div className="hub-card hub-about-card">
                <div className="hub-about-brand">
                  <img src="/sparkverse-mark.png" alt="Sparkverse logo" />
                  <div>
                    <strong>SPARKVERSE</strong>
                    <span>Organised by {content.people.noteOrg}</span>
                  </div>
                </div>
                <p className="hub-about-lede">{content.about.lede}</p>
                <p className="hub-card-copy">{content.about.body1}</p>
                <p className="hub-card-copy">{content.about.body2}</p>
                {content.about.imageUrl && (
                  <div className="hub-about-img">
                    <img src={content.about.imageUrl} alt={content.about.heading} />
                  </div>
                )}
                <div style={{ marginTop: "18px" }}>
                  <button
                    type="button"
                    className="hub-btn-primary"
                    onClick={() => setActiveSection("tracks")}
                  >
                    Choose Your Tracks <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* SECTION 5: ACHIEVEMENTS */}
          {activeSection === "achievements" && (
            <section className="hub-section" aria-labelledby="hub-ach-title">
              <div className="hub-section-head">
                <div>
                  <h2 id="hub-ach-title">Achievements &amp; Milestones</h2>
                  <p>
                    Track your Sparkverse readiness and participation milestones. Official awards and round results will be published here once announced by the organisers.
                  </p>
                </div>
              </div>

              <div className="hub-ach-grid">
                <div className="hub-card hub-ach-card is-done">
                  <CheckCircle2 size={20} aria-hidden="true" />
                  <div>
                    <h3>Student Profile Created</h3>
                    <p>Verified account issued with permanent Sparkverse ID <strong>{user.memberId}</strong>.</p>
                  </div>
                </div>
                <div className="hub-card hub-ach-card is-done">
                  <QrCode size={20} aria-hidden="true" />
                  <div>
                    <h3>Live Identity Pass Ready</h3>
                    <p>Your personal scannable QR pass is active in the sidebar and at <code>/pass/{user.memberId}</code>.</p>
                  </div>
                </div>
                <div className={`hub-card hub-ach-card${regs.length >= 1 ? " is-done" : ""}`}>
                  <Compass size={20} aria-hidden="true" />
                  <div>
                    <h3>First Track Registered</h3>
                    <p>
                      {regs.length >= 1
                        ? `Completed — registered for ${regs.length} track${regs.length > 1 ? "s" : ""}.`
                        : "Pending — pick your first track in the Tracks tab."}
                    </p>
                  </div>
                </div>
                <div className={`hub-card hub-ach-card${regs.length >= 2 ? " is-done" : ""}`}>
                  <Award size={20} aria-hidden="true" />
                  <div>
                    <h3>Multi-Track Explorer</h3>
                    <p>
                      {regs.length >= 2
                        ? `Unlocked — active across ${regs.length} Sparkverse tracks.`
                        : "Register for 2 or more tracks with your same email to unlock."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="hub-card hub-ach-note">
                <Menu size={16} aria-hidden="true" style={{ display: "none" }} />
                <strong>Event Awards &amp; Recognitions</strong>
                <p>
                  Official finalist badges, certificates, and track recognitions will be updated here after evaluation rounds conclude.
                </p>
              </div>
            </section>
          )}
        </main>
      </div>
      <FullscreenQrModal item={expandedQr} onClose={() => setExpandedQr(null)} />
    </div>
  );
}
