import type { ReactNode } from "react";
import "../../app/auth/theme.css";
import styles from "./AuthShell.module.css";

/** The three green strokes, same shape and size as the website header. */
function BrandMark() {
  return (
    <span className={styles.mark} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function AuthShell({
  ticketNumber,
  tagline,
  heading,
  subheading,
  children,
}: {
  ticketNumber?: string;
  tagline: string;
  heading: string;
  subheading: string;
  children: ReactNode;
}) {
  return (
    <div className="qless-auth-page">
      <aside className={styles.stub}>
        <a className={styles.brand} href="/" aria-label="Ndithini home">
          <BrandMark />
          <span>
            ndi<span className={styles.brandLight}>thini</span>
          </span>
        </a>
        <div className={styles.ticketBlock}>
          {ticketNumber && <span className={styles.ticketLabel}>Now serving</span>}
          {ticketNumber && <span className={styles.ticketNumber}>{ticketNumber}</span>}
          <p className={ticketNumber ? styles.tagline : `${styles.tagline} ${styles.taglineLead}`}>{tagline}</p>
        </div>
        <span className={styles.ticketLabel}>A Ndithini product</span>
      </aside>

      <section className={styles.formPanel}>
        <div className={styles.formInner}>
          <a className={styles.back} href="/">
            ← Back to website
          </a>
          <h1 className={styles.heading}>{heading}</h1>
          <p className={styles.subheading}>{subheading}</p>
          {children}
        </div>
      </section>
    </div>
  );
}
