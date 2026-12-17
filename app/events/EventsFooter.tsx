// app/events/EventsFooter.tsx
import Link from "next/link"
import styles from "./events.module.css"

export function EventsFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link className={styles.brand} href="/events" aria-label="ZozoEvents home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>zozo<span className={styles.brandLight}>events</span></span>
            </Link>
            <p>Ticketing and gate control for clubs, promoters and venues: WhatsApp sales, a box office, gate scanning and VIP tables.</p>
          </div>
          <nav className={styles.footLinks} aria-label="Explore ZozoEvents">
            <div>
              <h2>Explore</h2>
              <Link href="/events">Overview</Link>
              <Link href="/events/how-it-works">How it works</Link>
              <Link href="/events/guide">Guide</Link>
              <Link href="/events/pricing">Pricing</Link>
            </div>
            <div>
              <h2>Get started</h2>
              <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
              <a href="mailto:hello@ndithini.com?subject=Switch%20on%20ZozoEvents">Ask us to switch on ZozoEvents</a>
              <a href="mailto:hello@ndithini.com">hello@ndithini.com</a>
              <Link href="/lounge">Also: ZozoLounge for members’ venues</Link>
              <Link href="/shisha">Also: ZozoShisha for shisha sessions</Link>
              <Link href="/queue">Also: ZozoQueue for bookings &amp; queues</Link>
              <Link href="/">All products: ZozoApp</Link>
            </div>
          </nav>
        </div>
        <div className={styles.footBottom}>
          <span>© {new Date().getFullYear()} Ndithini. All rights reserved.</span>
          <span>A Ndithini product</span>
        </div>
      </div>
    </footer>
  )
}
