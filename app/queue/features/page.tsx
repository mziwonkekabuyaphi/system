import "../../auth/theme.css"
import styles from "../demo.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"
import { FeatureShowcase } from "../FeatureShowcase"
import { OTHER_FEATURES } from "../featureData"

export const metadata = {
  title: "ZozoQueue features — WhatsApp & kiosk booking and queueing",
  description: "Everything in ZozoQueue: WhatsApp booking, the self-service kiosk, live queue, waitlist, payments, staff, your own brand and more.",
}

const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"
const HOME_URL = "/queue"
const PRICING_URL = "/queue/pricing"

export default function FeaturesPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="features" />

      <section id="included">
        <div className={styles.wrapWide} style={{ maxWidth: 1160 }}>
          <p className={styles.sectionLabel}>Features</p>
          <div className={styles.sectionHead}>
            <h1>Everything the front of your shop needs, in one system.</h1>
          </div>
          <FeatureShowcase features={OTHER_FEATURES} />
          <p style={{ marginTop: 32 }}>
            Which plan includes what? <a href={PRICING_URL}>See the full comparison</a>.
          </p>
        </div>
      </section>

      <section id="retail">
        <div className={styles.wrapWide} style={{ maxWidth: 1160 }}>
          <div className={styles.sectionHead}>
            <h2>Sell at the counter with Till.</h2>
          </div>
          <p className={styles.sectionIntro}>
            An add-on for booking and queue businesses. Sell services and products on one sale, split it across cash,
            card and EFT, and let tracked stock count itself down. <a href="/queue/products/till">Try the Till</a> or{" "}
            <a href="/queue/docs/till">read how it works</a>.
          </p>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.wrap} style={{ textAlign: "center" }}>
          <h2 style={{ margin: "0 auto" }}>Want to see it on your own shop?</h2>
          <p style={{ marginLeft: "auto", marginRight: "auto" }}>
            We&rsquo;ll run ZozoQueue on your own WhatsApp number and kiosk, with your own services and hours, in a
            20-minute walkthrough.
          </p>
          <div className={styles.heroCtas} style={{ justifyContent: "center" }}>
            <a className={`${styles.btn} ${styles.btnPrimary}`} href={`${HOME_URL}#contact`}>
              Book a demo
            </a>
            <a className={`${styles.btn} ${styles.btnSecondary}`} href={SIGN_UP_URL}>
              Try for free
            </a>
          </div>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
