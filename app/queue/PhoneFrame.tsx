// app/queue/PhoneFrame.tsx
//
// The smartphone used by the chat demos: notch, status bar, chat header, tall scrolling screen and
// home indicator. It uses the same classes as the phone in ChatDemo, so every page shows one handset.
import type { ReactNode } from "react"
import styles from "./demo.module.css"

export function PhoneFrame({ title, initial, subtitle = "WhatsApp Business", children }: { title: string; initial: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className={styles.phone} aria-label={`${subtitle} chat with ${title}`}>
      <span className={styles.phoneNotch} aria-hidden="true" />
      <div className={styles.phoneStatus} aria-hidden="true">
        <span>9:41</span>
        <span className={styles.phoneStatusIcons}>
          <svg viewBox="0 0 18 12" width="15" height="10" fill="currentColor">
            <rect x="0" y="8" width="3" height="4" rx="0.8" />
            <rect x="5" y="5" width="3" height="7" rx="0.8" />
            <rect x="10" y="2.5" width="3" height="9.5" rx="0.8" />
            <rect x="15" y="0" width="3" height="12" rx="0.8" />
          </svg>
          <svg viewBox="0 0 26 12" width="22" height="10" fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="0.6" y="0.6" width="21" height="10.8" rx="3" />
            <rect x="2.4" y="2.4" width="14" height="7.2" rx="1.6" fill="currentColor" stroke="none" />
            <rect x="23" y="4" width="2" height="4" rx="1" fill="currentColor" stroke="none" />
          </svg>
        </span>
      </div>
      <div className={styles.phoneHead}>
        <span className={styles.phoneAvatar} aria-hidden="true">{initial}</span>
        <span>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
      </div>
      {children}
      <span className={styles.phoneHome} aria-hidden="true" />
    </div>
  )
}
