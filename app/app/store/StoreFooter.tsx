// app/store/StoreFooter.tsx
import Link from "next/link"
import styles from "./store.module.css"

export function StoreFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link className={styles.brand} href="/store" aria-label="WhatsApp Online Store home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>WhatsApp <span className={styles.brandLight}>Online Store</span></span>
            </Link>
            <p>Online ordering on WhatsApp for takeaways, bottle stores, bakeries and shops: menu, payment, delivery and a live order board.</p>
          </div>
          <nav className={styles.footLinks} aria-label="Explore WhatsApp Online Store">
            <div>
              <h2>Explore</h2>
              <Link href="/store">Overview</Link>
              <Link href="/store/how-it-works">How it works</Link>
              <Link href="/store/guide">Guide</Link>
              <Link href="/store/pricing">Pricing</Link>
            </div>
            <div>
              <h2>Get started</h2>
              <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
              <a href="mailto:hello@ndithini.com?subject=Switch%20on%20WhatsApp%20Online%20Store">Ask us to switch on the Online Store</a>
              <a href="mailto:hello@ndithini.com">hello@ndithini.com</a>
              <Link href="/events">Also: ZozoEvents for tickets and gates</Link>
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
