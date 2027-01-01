"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Compass,
  Lock,
  Menu,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import AuthModal, { type UserProfile } from "@/components/AuthModal";
import CoordinatorLoginModal, { type AdminProfile } from "@/components/CoordinatorLoginModal";
import EventTimeline from "@/components/EventTimeline";
import HeroCanvasLoader from "@/components/HeroCanvasLoader";
import MagneticLink from "@/components/MagneticLink";
import ScrollDirector from "@/components/ScrollDirector";
import TrackShowcase from "@/components/TrackShowcase";
import ThemeToggle from "@/components/ThemeToggle";
import { LanyardTeam, type LanyardMember } from "@/components/ui/lanyard-team";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import type { SiteContent } from "@/lib/cms";

const navigation = [
  ["About", "about"],
  ["Tracks", "tracks"],
  ["Experiences", "experiences"],
  ["Timeline", "schedule"],
  ["People", "team"],
];

function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.16 }}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <a href="#top" className={`wordmark${compact ? " wordmark-compact" : ""}`} aria-label="Sparkverse home">
      <span className="brand-mark" aria-hidden="true">
        <img src="/sparkverse-mark.png" alt="" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
      </span>
      <span className="wordmark-text">SPARK<span>VERSE</span></span>
    </a>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="section-label">
      <span className="label-rule" />
      <span>{children}</span>
    </div>
  );
}

export default function HomeClient({
  initialContent,
  initialUser = null,
}: {
  initialContent: SiteContent;
  initialUser?: UserProfile | null;
}) {
  const [content] = useState<SiteContent>(initialContent);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedGallery, setSelectedGallery] = useState<SiteContent["gallery"]["items"][number] | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [user, setUser] = useState<UserProfile | null>(initialUser);
  const [registeredTrackIds, setRegisteredTrackIds] = useState<string[]>([]);
  const [coordOpen, setCoordOpen] = useState(false);
  const [admin, setAdmin] = useState<AdminProfile | null>(null);

  const openAuth = (mode: "register" | "login") => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  useEffect(() => {
    const onAuthChanged = (event: Event) => {
      const detail = (event as CustomEvent<UserProfile | null>).detail ?? null;
      setUser(detail);
    };
    window.addEventListener("sparkverse:auth-changed", onAuthChanged);

    if (!initialUser) {
      fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { user: null }))
        .then((data: { user?: UserProfile | null }) => {
          if (data?.user) setUser(data.user);
        })
        .catch(() => {});
    }

    fetch("/api/admin/me", { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { admin: null }))
      .then((data: { admin?: AdminProfile | null }) => {
        if (data?.admin) setAdmin(data.admin);
      })
      .catch(() => {});

    return () => window.removeEventListener("sparkverse:auth-changed", onAuthChanged);
  }, [initialUser]);

  useEffect(() => {
    if (!user) {
      setRegisteredTrackIds([]);
      return;
    }
    const loadRegs = () => {
      fetch("/api/auth/my-registrations", { credentials: "same-origin", cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { registrations: [] }))
        .then((data: { registrations?: Array<{ trackId: string }> }) => {
          setRegisteredTrackIds((data.registrations ?? []).map((r) => r.trackId));
        })
        .catch(() => {});
    };
    loadRegs();
    window.addEventListener("sparkverse:reg-changed", loadRegs);
    return () => window.removeEventListener("sparkverse:reg-changed", loadRegs);
  }, [user]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(frame);
  }, [user]);

  useEffect(() => {
    if (!selectedGallery) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedGallery(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedGallery]);

  const teamMembers: LanyardMember[] = content.people.members.map((m) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    location: m.location,
    accent: m.accent,
    bio: m.bio,
    skills: m.skills,
    avatar: m.avatar || undefined,
  }));

  return (
    <MotionConfig reducedMotion="never">
      <main id="top">
        <ScrollDirector />
        <a className="skip-link" href="#main">Skip to content</a>

        <motion.header
          className="site-header"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="nav-shell">
            <Wordmark />
            <nav className={`desktop-nav${menuOpen ? " nav-active" : ""}`} aria-label="Main navigation">
              {navigation.map(([name, href]) => (
                <a key={href} href={`#${href}`} onClick={() => setMenuOpen(false)}>
                  {name}
                </a>
              ))}
            </nav>
            <div className="nav-actions">
              <ThemeToggle />
              {admin ? (
                <Link href="/admin" className="nav-login-btn nav-coord-active">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>Admin Panel</span>
                </Link>
              ) : (
                <button
                  type="button"
                  className="nav-login-btn"
                  onClick={() => setCoordOpen(true)}
                >
                  Coordinator
                </button>
              )}
              <button
                type="button"
                className={`nav-cta${user ? " nav-cta-profile" : ""}`}
                onClick={() => openAuth("register")}
              >
                {user ? (
                  <>
                    <UserRound size={14} aria-hidden="true" />
                    <span>{user.fullName.split(" ")[0]}</span>
                  </>
                ) : (
                  <>
                    Sign Up / Login <ArrowUpRight size={15} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
            <button
              className="menu-toggle"
              type="button"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
          <AnimatePresence>
            {menuOpen && (
              <motion.nav
                className="mobile-nav"
                aria-label="Mobile navigation"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24 }}
              >
                {navigation.map(([name, href], i) => (
                  <motion.a
                    key={href}
                    href={`#${href}`}
                    onClick={() => setMenuOpen(false)}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.03 }}
                  >
                    {name}
                    <ArrowUpRight size={16} />
                  </motion.a>
                ))}
                {admin ? (
                  <Link
                    href="/admin"
                    className="mobile-register-btn"
                    onClick={() => setMenuOpen(false)}
                  >
                    Coordinator Studio
                    <ArrowUpRight size={16} />
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="mobile-register-btn"
                    onClick={() => {
                      setMenuOpen(false);
                      setCoordOpen(true);
                    }}
                  >
                    Coordinator
                    <ArrowUpRight size={16} />
                  </button>
                )}
                <button
                  type="button"
                  className="mobile-register-btn"
                  onClick={() => {
                    setMenuOpen(false);
                    openAuth("register");
                  }}
                >
                  {user ? `${user.fullName.split(" ")[0]} — Profile` : "Sign Up / Login"}
                  <ArrowUpRight size={16} />
                </button>
              </motion.nav>
            )}
          </AnimatePresence>
        </motion.header>

        <div id="main">
          <section className="hero section-dark" data-parallax-layers aria-labelledby="hero-title">
            {content.hero.bannerImageUrl && (
              <div
                className="hero-custom-banner"
                data-parallax-layer="1"
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundImage: `url(${content.hero.bannerImageUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  opacity: 0.16,
                  pointerEvents: "none",
                }}
              />
            )}
            <div className="hero-ambient hero-ambient-navy" data-parallax-layer="1" aria-hidden="true" />
            <div className="hero-ambient hero-ambient-blue" data-parallax-layer="2" aria-hidden="true" />
            <div className="hero-layout content-width">
              <div className="hero-copy" data-parallax-layer="3">
                <motion.div
                  className="hero-kicker"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.08, duration: 0.55 }}
                >
                  <span className="live-dot" />
                  <span>{content.hero.kicker}</span>
                </motion.div>

                <motion.h1
                  id="hero-title"
                  className="hero-title"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.16, duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
                >
                  <span className="hero-title-word">{content.hero.titleMain}</span>
                  <span className="hero-title-word hero-title-accent">{content.hero.titleAccent}</span>
                  <span className="hero-title-dot" aria-hidden="true">.</span>
                </motion.h1>

                <motion.p
                  className="hero-tagline"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.28, duration: 0.6 }}
                >
                  {content.hero.tagline}
                </motion.p>

                <motion.p
                  className="hero-description"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.36, duration: 0.6 }}
                >
                  {content.hero.description}
                </motion.p>

                <motion.div
                  className="hero-actions"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.44, duration: 0.55 }}
                >
                  <MagneticLink className="button button-primary" href="#tracks">
                    {content.hero.primaryCta} <ArrowRight size={16} />
                  </MagneticLink>
                  <MagneticLink className="button button-secondary" href="#tracks">
                    {content.hero.secondaryCta} <ArrowRight size={16} />
                  </MagneticLink>
                </motion.div>
              </div>

              <div className="hero-visual" data-parallax-layer="4">
                <HeroCanvasLoader />
              </div>
            </div>

            <div className="hero-foot content-width" data-parallax-layer="2">
              <div className="hero-origin">
                <span>{content.hero.originLabel}</span>
                <b>{content.hero.originValue}</b>
              </div>
              <a className="scroll-cue" href="#about">
                <span>SCROLL TO DISCOVER</span>
                <span className="scroll-cue-icon">
                  <ArrowDown size={15} />
                </span>
              </a>
            </div>
          </section>

          {user && (
            <section className="student-portal-strip" aria-label="Logged-in student portal">
              <div className="content-width">
                <SpotlightCard className="student-portal-card border-beam-card">
                  <div className="student-portal-identity">
                    <span className="student-portal-kicker">
                      <ShieldCheck size={13} aria-hidden="true" />
                      MEMBER PORTAL UNLOCKED
                    </span>
                    <h2>
                      Welcome back, <span>{user.fullName.split(" ")[0]}.</span>
                    </h2>
                    <p>
                      <strong>{user.memberId}</strong> · {user.department} · {user.yearOfStudy}
                    </p>
                  </div>

                  <div className="student-portal-stats">
                    <div className="student-portal-stat">
                      <strong>{registeredTrackIds.length}</strong>
                      <span>Registered Tracks</span>
                    </div>
                    <div className="student-portal-stat">
                      <strong>{content.timeline.items.length}</strong>
                      <span>Timeline Milestones</span>
                    </div>
                  </div>

                  <div className="student-portal-actions">
                    <a href="#tracks" className="student-portal-btn student-portal-btn-primary">
                      <Compass size={14} aria-hidden="true" />
                      <span>Hack Tracks</span>
                    </a>
                    <a href="#schedule" className="student-portal-btn">
                      <CalendarDays size={14} aria-hidden="true" />
                      <span>Hack Timeline</span>
                    </a>
                    <button
                      type="button"
                      className="student-portal-btn"
                      onClick={() => openAuth("login")}
                    >
                      <QrCode size={14} aria-hidden="true" />
                      <span>My QRs &amp; Profile</span>
                    </button>
                  </div>
                </SpotlightCard>
              </div>
            </section>
          )}

          <section className="about section-pad" id="about">
            <div className="content-width about-layout">
              <Reveal className="about-heading-wrap">
                <SectionLabel>{content.about.label}</SectionLabel>
                <h2 className="display-heading" data-story-reveal>
                  {content.about.heading} <span>{content.about.headingAccent}</span>
                </h2>
                <div
                  className="about-stamp"
                  style={{
                    padding: "10px 0",
                    background: "transparent",
                    border: "none",
                  }}
                >
                  <img
                    src="/sparkverse-mark.png"
                    alt="Sparkverse logo"
                    style={{
                      width: "96px",
                      height: "96px",
                      objectFit: "contain",
                      display: "block",
                      filter: "drop-shadow(0 8px 24px rgba(0, 157, 255, 0.38))",
                    }}
                  />
                </div>
                {content.about.imageUrl && (
                  <div className="about-cms-image" style={{ marginTop: "20px", borderRadius: "16px", overflow: "hidden", border: "1px solid var(--line)" }}>
                    <img
                      src={content.about.imageUrl}
                      alt={content.about.heading}
                      style={{ width: "100%", maxHeight: "260px", objectFit: "cover", display: "block" }}
                    />
                  </div>
                )}
              </Reveal>
              <Reveal className="about-copy" delay={0.1}>
                <p className="eyebrow">{content.about.eyebrow}</p>
                <p className="about-lede">{content.about.lede}</p>
                <p className="body-copy">{content.about.body1}</p>
                <p className="body-copy">{content.about.body2}</p>
                <a className="text-link" href="#tracks">
                  {content.about.ctaText} <ArrowRight size={16} />
                </a>
                <div className="about-bento-strip" aria-label="Sparkverse highlights">
                  <SpotlightCard className="about-bento-tile">
                    <strong>{content.tracks.items.length}</strong>
                    <span>Innovation Tracks</span>
                  </SpotlightCard>
                  <SpotlightCard className="about-bento-tile">
                    <strong>QR</strong>
                    <span>Live Verified Passes</span>
                  </SpotlightCard>
                  <SpotlightCard className="about-bento-tile">
                    <strong>SV27</strong>
                    <span>Student Identity ID</span>
                  </SpotlightCard>
                  <SpotlightCard className="about-bento-tile">
                    <strong>100%</strong>
                    <span>Student-Led Movement</span>
                  </SpotlightCard>
                </div>
              </Reveal>
            </div>
            <div className="about-orbit-mark" data-parallax aria-hidden="true" />
          </section>

          {user ? (
            <>
              <TrackShowcase
                tracksContent={content.tracks}
                registeredTrackIds={registeredTrackIds}
              />

              <section className="experience-section section-pad" id="experiences">
                <div className="content-width">
                  <Reveal className="section-head experience-head">
                    <div>
                      <SectionLabel>{content.experiences.label}</SectionLabel>
                      <h2 className="display-heading" data-story-reveal>
                        {content.experiences.heading}<br /><span>{content.experiences.headingAccent}</span>
                      </h2>
                    </div>
                    <p className="section-intro">{content.experiences.intro}</p>
                  </Reveal>
                  <div className="experience-grid">
                    {content.experiences.items.map((item, index) => (
                      <Reveal key={item.id} delay={(index % 4) * 0.05} className={`experience-card experience-${item.kind}`}>
                        <SpotlightCard className="experience-spotlight">
                          <div className={`experience-art art-${item.kind}`} data-scroll-visual aria-hidden="true">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt=""
                                style={{ width: "100%", height: "100%", objectFit: "cover", position: "relative", zIndex: 1 }}
                              />
                            ) : (
                              <>
                                <span className="exp-shape exp-shape-a" />
                                <span className="exp-shape exp-shape-b" />
                                <span className="exp-shape exp-shape-c" />
                                <span className="exp-shape exp-shape-d" />
                              </>
                            )}
                          </div>
                          <div className="experience-info">
                            <div>
                              <h3>{item.title}</h3>
                              <p>{item.copy}</p>
                            </div>
                            <ArrowUpRight className="experience-arrow" size={18} />
                          </div>
                        </SpotlightCard>
                      </Reveal>
                    ))}
                  </div>
                </div>
              </section>

              <EventTimeline timelineContent={content.timeline} />
            </>
          ) : (
            <section className="member-lock-section section-dark section-pad" id="tracks" aria-labelledby="member-lock-heading">
              <span id="experiences" className="anchor-alias" aria-hidden="true" />
              <span id="schedule" className="anchor-alias" aria-hidden="true" />
              <div className="content-width">
                <SpotlightCard className="member-lock-card border-beam-card">
                  <div className="member-lock-badge">
                    <Lock size={14} aria-hidden="true" />
                    <span>STUDENT MEMBER ACCESS</span>
                  </div>
                  <h2 id="member-lock-heading">
                    Sign In to Unlock <span>Hack Tracks, Timelines &amp; Experiences.</span>
                  </h2>
                  <p>
                    Create your Sparkverse student profile or log in with your <strong>SV27</strong> ID (or email) to unlock all {content.tracks.items.length} innovation tracks, the full animated hack timeline &amp; schedule, instant track registration, and your live scannable QR passes.
                  </p>

                  <div className="member-lock-preview-grid">
                    <div className="member-lock-tile">
                      <Compass size={18} aria-hidden="true" />
                      <strong>{content.tracks.items.length} Hack Tracks</strong>
                      <span>Explore guidelines, rules, coordinators &amp; register</span>
                    </div>
                    <div className="member-lock-tile">
                      <CalendarDays size={18} aria-hidden="true" />
                      <strong>Hack Timeline &amp; Flow</strong>
                      <span>Full milestone schedule, rounds, timings &amp; venue</span>
                    </div>
                    <div className="member-lock-tile">
                      <QrCode size={18} aria-hidden="true" />
                      <strong>Personal &amp; Team QRs</strong>
                      <span>Instant registration badges synced to your profile</span>
                    </div>
                  </div>

                  <div className="member-lock-actions">
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => openAuth("register")}
                    >
                      Create Student Profile <ArrowRight size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => openAuth("login")}
                    >
                      Already Registered? Log In
                    </button>
                  </div>
                </SpotlightCard>
              </div>
            </section>
          )}

          <section className="team-section section-pad" id="team">
            <div className="content-width">
              <Reveal className="section-head team-head">
                <div>
                  <SectionLabel>{content.people.label}</SectionLabel>
                  <h2 className="display-heading" data-story-reveal>
                    {content.people.heading}<br /><span>{content.people.headingAccent}</span>
                  </h2>
                </div>
                <div className="team-intro">
                  <UsersRound size={22} strokeWidth={1.5} />
                  <p>{content.people.intro}</p>
                </div>
              </Reveal>
              <LanyardTeam
                members={teamMembers}
                event="SPARKVERSE"
                description="Drag a badge to swing it, or flip it to read the back."
                labels={{
                  flip: "Flip badge",
                  flipBack: "Show front",
                  about: "Role",
                  access: "Event pass",
                }}
              />
              <Reveal className="organizer-note">
                <span className="organizer-mark">
                  <img src="/sparkverse-mark.png" alt="" style={{ width: "22px", height: "22px", objectFit: "contain", display: "block" }} />
                </span>
                <div>
                  <span>{content.people.noteLabel}</span>
                  <strong>{content.people.noteOrg}</strong>
                </div>
                <span className="organizer-note-copy">{content.people.noteCopy}</span>
              </Reveal>
            </div>
          </section>

          <section className="gallery-section section-dark section-pad" id="gallery">
            <div className="content-width">
              <Reveal className="section-head gallery-head">
                <div>
                  <SectionLabel>{content.gallery.label}</SectionLabel>
                  <h2 className="display-heading" data-story-reveal>
                    {content.gallery.heading}<br /><span>{content.gallery.headingAccent}</span>
                  </h2>
                </div>
                <p className="section-intro">{content.gallery.intro}</p>
              </Reveal>
              <div className="gallery-grid">
                {content.gallery.items.map((item, index) => (
                  <Reveal key={item.id} delay={(index % 3) * 0.06} className={`gallery-card ${item.size}`}>
                    <button
                      className={`gallery-visual ${item.shape}`}
                      data-scroll-visual
                      type="button"
                      aria-label={`Open ${item.title} preview`}
                      onClick={() => setSelectedGallery(item)}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          style={{ width: "100%", height: "100%", objectFit: "cover", position: "absolute", inset: 0 }}
                        />
                      ) : (
                        <>
                          <span className="gallery-visual-grid" />
                          <span className="gallery-object object-a" />
                          <span className="gallery-object object-b" />
                          <span className="gallery-object object-c" />
                        </>
                      )}
                      <span className="gallery-view"><ArrowUpRight size={16} /></span>
                    </button>
                    <div className="gallery-caption">
                      <h3>{item.title}</h3>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
        </div>

        <AnimatePresence>
          {selectedGallery && (
            <motion.div
              className="gallery-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={`${selectedGallery.title} preview`}
              onClick={() => setSelectedGallery(null)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <motion.div
                className="gallery-lightbox-panel"
                onClick={(event) => event.stopPropagation()}
                initial={{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.24 }}
              >
                <button
                  type="button"
                  className="gallery-lightbox-close"
                  aria-label="Close gallery preview"
                  onClick={() => setSelectedGallery(null)}
                >
                  <X size={18} />
                </button>
                <div className={`gallery-lightbox-art ${selectedGallery.shape}`} aria-hidden="true">
                  {selectedGallery.imageUrl ? (
                    <img
                      src={selectedGallery.imageUrl}
                      alt={selectedGallery.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit" }}
                    />
                  ) : (
                    <>
                      <span className="gallery-visual-grid" />
                      <span className="gallery-object object-a" />
                      <span className="gallery-object object-b" />
                      <span className="gallery-object object-c" />
                    </>
                  )}
                </div>
                <div className="gallery-lightbox-caption">
                  <h2>{selectedGallery.title}</h2>
                  <p>
                    {selectedGallery.imageUrl
                      ? "Uploaded via Sparkverse Coordinator Studio."
                      : "Event photography will be added here once available."}
                  </p>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AuthModal
          open={authOpen}
          initialMode={authMode}
          onClose={() => setAuthOpen(false)}
          user={user}
          onAuthenticated={(profile) => setUser(profile)}
          onLoggedOut={() => setUser(null)}
        />

        <CoordinatorLoginModal
          open={coordOpen}
          onClose={() => setCoordOpen(false)}
          onAuthenticated={(profile) => setAdmin(profile)}
        />

        <footer className="site-footer section-dark" id="contact">
          <div className="content-width">
            <div className="footer-main">
              <div className="footer-brand">
                <Wordmark compact />
                <p>{content.footer.tagline}</p>
                <span>
                  {content.footer.originLabel}<br />
                  <b>{content.footer.originValue}</b>
                </span>
              </div>
              <div className="footer-nav">
                <span className="footer-heading">EXPLORE</span>
                <div>
                  {navigation.map(([name, href]) => (
                    <a key={href} href={`#${href}`}>
                      {name}
                      <ArrowUpRight size={13} />
                    </a>
                  ))}
                </div>
              </div>
              <div className="footer-connect">
                <span className="footer-heading">STAY CONNECTED</span>
                <p>{content.footer.connectCopy}</p>
                <ul>
                  <li>Instagram <span>coming soon</span></li>
                  <li>LinkedIn <span>coming soon</span></li>
                  <li>YouTube <span>coming soon</span></li>
                </ul>
              </div>
              <div className="footer-contact">
                <span className="footer-heading">SAY HELLO</span>
                <p>{content.footer.contactCopy}</p>
                <a href="#top" className="back-top">
                  Back to top <ArrowUpRight size={14} />
                </a>
              </div>
            </div>
            <div className="footer-bottom">
              <span>© {new Date().getFullYear()} SPARKVERSE · {content.footer.originValue}</span>
              <span>{content.footer.bottomRight}</span>
            </div>
          </div>
        </footer>
      </main>
    </MotionConfig>
  );
}
