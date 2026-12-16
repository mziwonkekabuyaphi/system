// app/lounge/LoungeFooter.tsx
import Link from "next/link"
import styles from "./lounge.module.css"

export function LoungeFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link className={styles.brand} href="/lounge" aria-label="ZozoLounge home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>zozo<span className={styles.brandLight}>lounge</span></span>
            </Link>
            <p>Member IDs, a door check, timed pod sessions and a closing checklist for adults-only members’ venues.</p>
          </div>
          <nav className={styles.footLinks} aria-label="Explore ZozoLounge">
            <div>
              <h2>Explore</h2>
              <Link href="/lounge">Overview</Link>
              <Link href="/lounge/how-it-works">How it works</Link>
              <Link href="/lounge/guide">Guide</Link>
              <Link href="/lounge/pricing">Pricing</Link>
            </div>
            <div>
              <h2>Get started</h2>
              <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
              <a href="mailto:hello@ndithini.com?subject=Switch%20on%20ZozoLounge">Ask us to switch on ZozoLounge</a>
              <a href="mailto:hello@ndithini.com">hello@ndithini.com</a>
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
