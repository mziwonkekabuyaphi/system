// app/(zozo)/ZozoFooter.tsx
//
// The footer of the ZozoApp platform site. The Products column is built from modules.ts.

import Link from "next/link"
import { CONTACT_EMAIL, MODULES, SIGN_IN_URL, SIGN_UP_URL, mailto } from "./modules"
import styles from "./zozo.module.css"

export function ZozoFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link className={styles.brand} href="/" aria-label="ZozoApp home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>zozo<span className={styles.brandLight}>app</span></span>
            </Link>
            <p>One platform for the modules your business runs on. Switch on what you need.</p>
          </div>
          <nav className={styles.footLinks} aria-label="ZozoApp links">
            <div>
              <h2>Products</h2>
              {MODULES.map((m) =>
                m.href ? (
                  <Link key={m.key} href={m.href}>{m.name}</Link>
                ) : (
                  <span key={m.key} className={styles.footSoon}>{m.name} <small>soon</small></span>
                ),
              )}
            </div>
            <div>
              <h2>ZozoApp</h2>
              <Link href="/">Overview</Link>
              <Link href="/#modules">Modules</Link>
              <Link href="/pricing">Pricing</Link>
            </div>
            <div>
              <h2>Get started</h2>
              <a href={SIGN_UP_URL}>Create an account</a>
              <a href={SIGN_IN_URL}>Sign in</a>
              <a href={mailto("ZozoApp enquiry")}>{CONTACT_EMAIL}</a>
            </div>
          </nav>
        </div>
        <div className={styles.footBottom}>
          <span>© {new Date().getFullYear()} Ndithini. All rights reserved.</span>
          <span><Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link></span>
          <span>A Ndithini platform</span>
        </div>
      </div>
    </footer>
  )
}
