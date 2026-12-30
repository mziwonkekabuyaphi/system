import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { ChatDemo } from "../../ChatDemo"

export const metadata: Metadata = {
  title: "ZozoQueue WhatsApp & SMS — bookings in chat, updates by text",
  description: "Customers book on WhatsApp, and booking messages can also go by SMS from your own SMSPortal account.",
}

// Keep these two lists in step with lib/sms/events.ts.
const CHOICES = [
  ["SMS if WhatsApp can’t send", "The customer still hears from you when a WhatsApp can’t be delivered."],
  ["WhatsApp and SMS", "The message goes both ways."],
  ["SMS only", "The message goes by text. WhatsApp is the backup if the SMS can’t go."],
  ["No SMS", "That message stays on WhatsApp only."],
]

const MESSAGES = ["Booking confirmation", "Booking approved or declined", "Booking reminder", "Booking cancelled by the shop", "Payment link"]

export default function WhatsAppSmsPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Book on WhatsApp. Reach people by SMS too.</h1>
          <p className={hero.lead}>
            Customers book, reschedule and cancel in a WhatsApp chat, and you choose which booking messages also go by SMS.
          </p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Try a WhatsApp booking.</h2>
          </div>
          <IndustryProvider locked>
            <ChatDemo />
          </IndustryProvider>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>You decide when a text goes out.</h2>
          </div>
          <p className={styles.sectionIntro}>Set this for each of these messages: {MESSAGES.join(", ").toLowerCase()}.</p>
          <ul className={own.cases}>
            {CHOICES.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Your own SMS account.</h2>
          </div>
          <p className={styles.sectionIntro}>
            Connect your SMSPortal account in Settings and send yourself a test. SMSPortal bills you directly for the messages you send.
          </p>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
