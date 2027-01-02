"use client";

import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Compass,
  Lightbulb,
  MessageSquareText,
  QrCode,
  Rocket,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";

const WHY_ITEMS = [
  {
    Icon: Lightbulb,
    title: "Solve Real-World Problems",
    copy: "Work on practical challenges that push you beyond theory into structured thinking, prototyping, and action.",
  },
  {
    Icon: Compass,
    title: "Five Distinct Tracks",
    copy: "Pick the format that fits your strengths — Innovation, Entrepreneurship, Technology, Pitching, or Creative & Social Media.",
  },
  {
    Icon: UsersRound,
    title: "Cross-Disciplinary Collaboration",
    copy: "Participate individually or team up with peers across departments and academic years to build stronger ideas together.",
  },
  {
    Icon: MessageSquareText,
    title: "Pitch & Present With Confidence",
    copy: "Sharpen how you explain ideas, defend choices, and respond to questions in front of audiences and mentors.",
  },
  {
    Icon: QrCode,
    title: "Verified Digital Passes",
    copy: "Get a unique Sparkverse ID (SV27...) with a public Profile QR and coordinator-only Event QR for each track you join.",
  },
  {
    Icon: Sparkles,
    title: "Student-Led Movement",
    copy: "Organised by students through Spark Innovation Centre, designed to make room for experiments, curiosity, and execution.",
  },
];

const FAQ_ITEMS = [
  {
    q: "What is SparkVerse?",
    a: "SparkVerse is a student-led innovation event organised through Spark Innovation Centre, bringing together problem-solving, entrepreneurship, technology, pitching, and creative media across five focused competition tracks.",
  },
  {
    q: "Who can participate?",
    a: "Students across departments and years of study (First through Fourth Year) can create a Sparkverse profile and register. Exact eligibility and external-college policies will be confirmed by the organisers.",
  },
  {
    q: "Can I register for more than one track?",
    a: "Yes. Once you sign up with your Sparkverse profile, you can register for multiple tracks using the same email address. Each registered track generates its own Event QR inside your Student Portal.",
  },
  {
    q: "Is participation individual or in a team?",
    a: "Both options are supported depending on the track policy. When registering for a track, choose Individual or Team — for team entries, enter the team size, team name, and teammate names.",
  },
  {
    q: "How do the Profile QR and Event QR work?",
    a: "Your Profile QR (linked to your Sparkverse ID) can be scanned with Google Lens to show your verified profile details only. Your Track Event QR is private and can only be scanned by the assigned track coordinator at check-in.",
  },
  {
    q: "When and where will SparkVerse take place?",
    a: "Official dates, reporting timings, venue details, and round-wise deadlines will be announced and updated directly in the Event Schedule section and on each track page once finalised.",
  },
  {
    q: "How do I edit my profile or contact coordinators?",
    a: "Log in to your Student Portal to edit your profile details, update your password, or view your track passes. Verified track coordinators and contact numbers appear on each dedicated track page once assigned.",
  },
];

export function WhyParticipateSection() {
  return (
    <section
      className="sv-why-section section-pad"
      id="why-participate"
      aria-labelledby="why-participate-heading"
    >
      <div className="content-width">
        <div className="section-head sv-why-head">
          <div>
            <div className="section-label">
              <span className="label-rule" />
              <span>WHY SPARKVERSE</span>
            </div>
            <h2 id="why-participate-heading" className="display-heading">
              WHY PARTICIPATE IN <span>SPARKVERSE?</span>
            </h2>
          </div>
          <p className="section-intro">
            Built for students who want to think boldly, collaborate across branches, and test real ideas in a structured, supportive setting.
          </p>
        </div>

        <div className="sv-why-grid">
          {WHY_ITEMS.map(({ Icon, title, copy }) => (
            <article key={title} className="sv-why-card">
              <span className="sv-why-icon" aria-hidden="true">
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      className="sv-faq-section section-pad"
      id="faqs"
      aria-labelledby="faqs-heading"
    >
      <div className="content-width sv-faq-layout">
        <div className="sv-faq-intro">
          <div className="section-label">
            <span className="label-rule" />
            <span>FAQS</span>
          </div>
          <h2 id="faqs-heading" className="display-heading">
            FREQUENTLY ASKED <span>QUESTIONS.</span>
          </h2>
          <p className="section-intro">
            Quick answers on eligibility, track registration, teams, QR passes, and event updates. Official schedule and policy updates will appear here as confirmed.
          </p>
        </div>

        <div className="sv-faq-list" role="region" aria-label="Frequently asked questions">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `sv-faq-panel-${idx}`;
            return (
              <div
                key={item.q}
                className={`sv-faq-item${isOpen ? " is-open" : ""}`}
              >
                <button
                  type="button"
                  className="sv-faq-trigger"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    size={18}
                    aria-hidden="true"
                    className="sv-faq-chevron"
                  />
                </button>
                {isOpen && (
                  <div id={panelId} className="sv-faq-panel">
                    <p>{item.a}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function RegistrationCtaSection({
  onRegister,
}: {
  onRegister: () => void;
}) {
  return (
    <section
      className="sv-regcta-section section-dark"
      id="register-cta"
      aria-labelledby="register-cta-heading"
    >
      <div className="content-width">
        <div className="sv-regcta-card">
          <div className="sv-regcta-copy">
            <div className="section-label">
              <span className="label-rule" />
              <span>READY TO JOIN?</span>
            </div>
            <h2 id="register-cta-heading">
              TURN YOUR IDEA INTO <span>MOMENTUM.</span>
            </h2>
            <p>
              Create your Sparkverse profile to receive your unique Spark ID (SV27...) and register for one or more tracks with verified digital passes.
            </p>
            <div className="sv-regcta-trust">
              <ShieldCheck size={15} aria-hidden="true" />
              <span>Organised by Spark Innovation Centre · Multi-track registration supported</span>
            </div>
          </div>

          <div className="sv-regcta-actions">
            <button
              type="button"
              className="button button-primary sv-regcta-btn"
              onClick={onRegister}
            >
              <Rocket size={16} aria-hidden="true" />
              <span>Register for SparkVerse</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            <a href="#tracks" className="button button-secondary sv-regcta-btn">
              <span>Explore All 5 Tracks</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function MobileStickyRegisterBar({
  onRegister,
}: {
  onRegister: () => void;
}) {
  return (
    <div className="sv-mobile-reg-bar" role="region" aria-label="Quick registration">
      <a href="#tracks" className="sv-mobile-reg-link">
        <Compass size={15} aria-hidden="true" />
        <span>Tracks</span>
      </a>
      <button
        type="button"
        className="sv-mobile-reg-cta"
        onClick={onRegister}
      >
        <span>Register Now</span>
        <ArrowRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
