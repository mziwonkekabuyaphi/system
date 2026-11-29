import type { ReactNode } from "react";
import styles from "./docs.module.css";
import { SiteFooter } from "../SiteFooter";

// Shared by every docs page: top bar, left-hand topic list, closing help strip.
export const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup";
export const PRICING_URL = "/demo/pricing";
export const HOW_URL = "/demo/how-it-works";
export const DEMO_URL = "/demo/live";
export const CONTACT_EMAIL = "hello@ndithini.com";

const DOCS_HOME = "/demo/docs";

/**
 * The left-hand topic list. Topics move to their own page one at a time: when you convert one,
 * point its href at the new page (like "solutions" below) and move its content there.
 * Every topic now has its own page; the docs home (page.tsx) lists them using the blurbs.
 */
export const TOC = [
  { id: "solutions", label: "What it solves", href: `${DOCS_HOME}/solutions`, blurb: "The everyday problems ZozoQueue removes, problem by problem." },
  { id: "pieces", label: "The pieces", href: `${DOCS_HOME}/pieces`, blurb: "WhatsApp assistant, kiosk, waiting-area screen, dashboard and clock-in." },
  { id: "setup", label: "Set up, step by step", href: `${DOCS_HOME}/setup`, blurb: "From sign-up to your first live customer." },
  { id: "reference", label: "Settings reference", href: `${DOCS_HOME}/reference`, blurb: "Every booking and queue setting, with its default." },
  { id: "website", label: "Your landing page", href: `${DOCS_HOME}/website`, blurb: "A Booking and Queue landing page for your shop, on the Business plan." },
  { id: "locations", label: "Multiple locations", href: `${DOCS_HOME}/locations`, blurb: "Run more than one branch, each with its own queue, bookings, staff and hours (Business plan)." },
  { id: "payments", label: "Payments & deposits", href: `${DOCS_HOME}/payments`, blurb: "Take payment or a deposit when customers book, with a deadline and refund policy." },
  { id: "whatsapp", label: "Connect your WhatsApp", href: `${DOCS_HOME}/whatsapp`, blurb: "Connect your own number by signing in with Meta. Optional, and we never see your password." },
  { id: "ai", label: "Your own AI", href: `${DOCS_HOME}/ai`, blurb: "Add your own Claude or OpenAI key to make the WhatsApp assistant smarter." },
  { id: "domain", label: "Your own domain", href: `${DOCS_HOME}/domain`, blurb: "Show your booking page on your own web address." },
  { id: "staff", label: "Staff, shifts & staff bot", href: `${DOCS_HOME}/staff`, blurb: "PIN-pad clock-in, rotas and swaps, and the WhatsApp bot for your staff." },
  { id: "team", label: "Roles & access", href: `${DOCS_HOME}/team`, blurb: "Who can do what: Owner/Admin and Staff." },
  { id: "billing", label: "Visits & billing", href: `${DOCS_HOME}/billing`, blurb: "How a visit is counted and how to change plan." },
  { id: "troubleshooting", label: "Troubleshooting", href: `${DOCS_HOME}/troubleshooting`, blurb: "Fixes for the questions we hear most." },
];

export function DocsShell({ current, hero, children }: { current?: string; hero?: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <header className={styles.siteNav}>
        <div className={styles.siteNavInner}>
          <a className={styles.brand} href="/" aria-label="ZozoQueue home">
            <span className={styles.brandMark} aria-hidden="true"><span /><span /><span /></span>
            <span>zozo<span className={styles.brandLight}>queue</span></span>
          </a>
          <nav className={styles.primaryNav} aria-label="Main navigation">
            <a href="/">Overview</a>
            <a href="/demo/how-it-works">How it works</a>
            <a href="/demo/live">Live demo</a>
            <a href="/demo/docs" aria-current="page">Docs</a>
          </nav>
          <div className={styles.navActions}>
            <a className={styles.signIn} href="https://system-eta-azure.vercel.app/login">Sign in</a>
            <a className={styles.navCta} href={SIGN_UP_URL}>Try it free</a>
          </div>
        </div>
      </header>
      {hero}

      <div className={styles.wrapWide}>
        <div className={styles.layout}>
          <nav className={styles.toc} aria-label="Documentation topics">
            {TOC.map((t) => (
              <a key={t.id} href={t.href} aria-current={t.id === current ? "page" : undefined}>
                {t.label}
              </a>
            ))}
          </nav>
          <main className={styles.content}>{children}</main>
        </div>
      </div>

      <section className={styles.closing}>
        <div className={styles.wrap}>
          <span className={styles.kicker}>WE&apos;RE HERE TO HELP</span>
          <h2>Stuck on a step?</h2>
          <p>
            Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and a person will help you get live.
          </p>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
