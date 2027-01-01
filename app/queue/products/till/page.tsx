import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import frame from "./till.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { TillPanel } from "../../dashboard/till/TillPanel"

export const metadata: Metadata = {
  title: "ZozoQueue Till — sell services and products at the counter",
  description: "A point of sale for booking and queue businesses: cash, card, EFT and split payments, with stock that counts itself down.",
}

// Keep in step with app/admin/pos and the create_pos_sale / void_pos_sale database functions.
const POINTS = [
  ["Services and products", "Ring up the haircut and the beard oil on one sale. Your services and products are already on the screen."],
  ["Cash, card and EFT", "Take one, or split a sale across them. Card and EFT are recorded here and charged on your own card machine or bank."],
  ["Change worked out", "Tap the note the customer hands over and the till shows what to give back."],
  ["Stock counts down", "Products you track drop as you sell them, and the till won’t sell more than you have."],
  ["No double sales", "If the connection drops and you press Complete again, the sale is still only recorded once."],
  ["Receipts", "Print a receipt on the receipt printer connected to your counter PC, and print it again if needed."],
  ["Voids with a reason", "A manager can void a sale, say why, and put the products back in stock. The sale stays on record."],
]

export default function TillPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Ring it up where you queue them up.</h1>
          <p className={hero.lead}>Sell services and products at your counter, in the same system as your bookings and queue.</p>
          <p className={hero.lead}>An add-on for booking and queue businesses. Ask us to switch it on.</p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide} style={{ maxWidth: 1160 }}>
          <div className={styles.sectionHead}>
            <h2>Try a sale.</h2>
          </div>
          <p className={styles.sectionIntro}>Sample shop and sample prices. Nothing is saved, charged or printed.</p>
          <div data-admin-theme="cream" className={`text-ink ${frame.frame}`}>
            <TillPanel shopName="Mzido’s Barbershop" currency="ZAR" timezone="Africa/Johannesburg" canVoid />
          </div>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>What you get</h2>
          </div>
          <ul className={own.cases}>
            {POINTS.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
