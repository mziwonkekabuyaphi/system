import styles from "./queueFooter.module.css"
import { INDUSTRY_PAGES, industryHref } from "./industryPages"
import { QUEUE_PRODUCTS } from "./products"

export function QueueFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.top}>
          <div className={styles.brandBlock}>
            <a className={styles.brand} href="/queue" aria-label="ZozoQueue home">
              <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
              <span>zozo<span className={styles.light}>queue</span></span>
            </a>
            <p>WhatsApp and kiosk booking for businesses that never stop.</p>
          </div>
          <nav className={styles.links} aria-label="Explore ZozoQueue">
            <div><h2>Explore</h2><a href="/queue">Overview</a><a href="/queue/features">Features</a><a href="/queue/integrations">Integrations</a><a href="/queue/how-it-works">How it works</a><a href="/queue/industries">Industries</a><a href="/queue/docs">Docs</a><a href="/queue/pricing">Pricing</a><a href="/shisha">Shisha lounges</a><a href="/lounge">Members’ lounges</a><a href="/events">Events &amp; ticketing</a><a href="/store">WhatsApp Online Store</a><a href="/">All products: ZozoApp</a></div>
            <div><h2>Products</h2>{QUEUE_PRODUCTS.map((p) => <a key={p.href} href={p.href}>{p.label}</a>)}</div>
            <div><h2>Industries</h2>{INDUSTRY_PAGES.map((p) => <a key={p.slug} href={industryHref(p.slug)}>{p.name}</a>)}</div>
            <div><h2>Get started</h2><a href="https://system-eta-azure.vercel.app/login">Sign in</a><a href="https://system-eta-azure.vercel.app/signup">Try it free</a><a href="mailto:hello@ndithini.com">Book a demo</a><a href="mailto:hello@ndithini.com">hello@ndithini.com</a></div>
          </nav>
        </div>
        <div className={styles.bottom}><span>© {new Date().getFullYear()} Ndithini. All rights reserved.</span><span>A Ndithini product</span></div>
      </div>
    </footer>
  )
}
