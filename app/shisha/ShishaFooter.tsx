// app/shisha/ShishaFooter.tsx
import Link from "next/link"
import styles from "./shisha.module.css"
import { SHISHA_PRODUCTS, productHref } from "./products"

export function ShishaFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footTop}>
          <div className={styles.footBrand}>
            <Link className={styles.brand} href="/shisha" aria-label="ZozoShisha home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>zozo<span className={styles.brandLight}>shisha</span></span>
            </Link>
            <p>Live timers, WhatsApp requests and refill alerts for shisha venues.</p>
          </div>
          <nav className={styles.footLinks} aria-label="Explore ZozoShisha">
            <div>
              <h2>Explore</h2>
              <Link href="/shisha">Overview</Link>
              <Link href="/shisha/how-it-works">How it works</Link>
              <Link href="/shisha/guide">Guide</Link>
              <Link href="/shisha/pricing">Pricing</Link>
            </div>
            <div>
              <h2>Products</h2>
              {SHISHA_PRODUCTS.map((p) => <Link key={p.slug} href={productHref(p.slug)}>{p.label}</Link>)}
            </div>
            <div>
              <h2>More from Zozo</h2>
              <Link href="/queue">ZozoQueue: bookings &amp; queues</Link>
              <Link href="/lounge">Members’ lounges</Link>
              <Link href="/events">Events &amp; ticketing</Link>
              <Link href="/store">WhatsApp Online Store</Link>
              <Link href="/">All products: ZozoApp</Link>
            </div>
            <div>
              <h2>Get started</h2>
              <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
              <a href="mailto:hello@ndithini.com?subject=Switch%20on%20Shisha">Ask us to switch on Shisha</a>
              <a href="mailto:hello@ndithini.com">hello@ndithini.com</a>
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
