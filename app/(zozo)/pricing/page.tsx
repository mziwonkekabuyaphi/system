// app/(zozo)/pricing/page.tsx: ZozoApp pricing overview ("/pricing").
// Deliberately shows NO prices of its own: each module's price lives on that module's pricing page (which reads the
// same tables the invoices use), so a number can't drift. This page only says how each module is billed and links there.

import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, ArrowUpRight } from "lucide-react"

import { ModuleIcon } from "../ModuleIcon"
import { MODULES, SIGN_UP_URL, mailto } from "../modules"
import styles from "../zozo.module.css"

export const metadata: Metadata = {
  title: "Pricing",
  description: "ZozoApp modules are billed one by one: monthly plans or pay per use. See how each module is billed and find its pricing page.",
}

export default function ZozoPricing() {
  return (
    <>
      <section className={styles.pageHero}>
        <div className={styles.wrap}>
          <div className={styles.priceIntro}>
            <span className={styles.kicker}>Pricing</span>
            <h1 style={{ marginTop: 14 }}>Pay for the modules <em>you use.</em></h1>
            <p className={styles.lead}>There is no single ZozoApp price. Each module is billed on its own terms, so you never pay for something you haven’t switched on.</p>
          </div>
        </div>
      </section>

      <section className={styles.section} style={{ paddingTop: 24 }}>
        <div className={styles.wrap}>
          <div className={styles.priceTable}>
            <div className={`${styles.priceRow} ${styles.priceHead}`}>
              <span>Module</span><span>How it is billed</span><span>Where to see prices</span><span />
            </div>
            {MODULES.map((m) => (
              <div key={m.key} className={styles.priceRow} style={{ ["--a" as string]: m.accent }}>
                <div className={styles.priceName}>
                  <span className={styles.cardIcon}><ModuleIcon name={m.icon} size={18} /></span>
                  <span><b>{m.name}</b><small>{m.tagline}</small></span>
                </div>
                <span className={styles.priceBilling}>{m.billing}</span>
                <span className={styles.priceNote}>{m.pricingHref ? "On the module’s own pricing page" : "Ask us for a quote. Its own website is coming soon."}</span>
                {m.pricingHref ? (
                  <Link className={styles.priceLink} href={m.pricingHref}>See pricing <ArrowRight size={15} /></Link>
                ) : (
                  <a className={styles.priceLink} href={mailto(`Quote for ${m.name}`)}>Ask us <ArrowUpRight size={15} /></a>
                )}
              </div>
            ))}
          </div>
          <p className={styles.note}>Staff are billed once per business, not once per module. Want several modules together? Ask us and we’ll put a quote together for the whole mix.</p>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.wrap}>
          <h2>Not sure what you need? <em>Tell us.</em></h2>
          <p>Describe your business and we’ll suggest the modules that fit.</p>
          <div className={styles.btnRow}>
            <a className={styles.btnPrimary} href={SIGN_UP_URL}>Get started <ArrowUpRight size={17} /></a>
            <a className={styles.btnGhost} href={mailto("ZozoApp quote")}>Ask for a quote <ArrowUpRight size={16} /></a>
          </div>
        </div>
      </section>
    </>
  )
}
