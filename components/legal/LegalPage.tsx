// components/legal/LegalPage.tsx: the shared frame for /terms and /privacy.

import type { ReactNode } from "react"
import Link from "next/link"
import { LEGAL } from "@/lib/legal/company"
import styles from "./LegalPage.module.css"

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const company = [
    LEGAL.COMPANY_NAME,
    LEGAL.REGISTRATION_NUMBER && `Registration number ${LEGAL.REGISTRATION_NUMBER}`,
    LEGAL.PHYSICAL_ADDRESS,
  ].filter(Boolean)

  return (
    <div className={styles.page}>
      <main className={styles.wrap}>
        <Link className={styles.back} href="/">← {LEGAL.PRODUCT} home</Link>
        <h1>{title}</h1>
        <p className={styles.meta}>Version {LEGAL.VERSION}</p>
        {LEGAL.IS_DRAFT && (
          <p className={styles.draft} role="note">Draft. This wording is still being reviewed and may change.</p>
        )}
        {children}
        <div className={styles.foot}>
          <p>{company.join(" · ")}</p>
          <p>
            <a href={`mailto:${LEGAL.EMAIL}`}>{LEGAL.EMAIL}</a> · <Link href="/terms">Terms of Service</Link> ·{" "}
            <Link href="/privacy">Privacy Policy</Link>
          </p>
        </div>
      </main>
    </div>
  )
}
