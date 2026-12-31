import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { PhoneFrame } from "../../PhoneFrame"

export const metadata: Metadata = {
  title: "ZozoQueue SMS & Email — booking and queue updates by text",
  description: "Send booking and queue messages by SMS from your own SMSPortal or BulkSMS account. Email notifications are coming soon.",
}

// Keep these lists in step with lib/sms/events.ts and lib/email/events.ts.
const CHOICES = [
  ["SMS if WhatsApp can’t send", "The customer still hears from you when a WhatsApp can’t be delivered."],
  ["WhatsApp and SMS", "The message goes both ways."],
  ["SMS only", "The message goes by text. WhatsApp is the backup if the SMS can’t go."],
  ["No SMS", "That message stays on WhatsApp only."],
]

const MESSAGES = [
  "Booking confirmation", "Booking approved or declined", "Booking reminder", "Booking cancelled by the shop", "Payment link",
  "Joined the queue", "Nearly your turn", "Called",
]

export default function SmsEmailPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Reach customers by text too.</h1>
          <p className={hero.lead}>
            Choose which booking and queue messages go by SMS. Email notifications are coming soon.
          </p>
        </div>
      </section>

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>What your customer gets.</h2>
          </div>
          <PhoneFrame title="Mzansi Cuts" initial="M" subtitle="Text message">
            <div className={styles.phoneBody}>
              <div className={styles.rowBot}>
                <div className={`${styles.bubble} ${styles.bubbleBot}`}>Mzansi Cuts: Reminder, your haircut is tomorrow at 10:30.</div>
              </div>
              <div className={styles.rowBot}>
                <div className={`${styles.bubble} ${styles.bubbleBot}`}>Mzansi Cuts: It’s your turn. Please come to the front.</div>
              </div>
            </div>
          </PhoneFrame>
          <p className={styles.demoFine} style={{ textAlign: "center" }}>Example messages. Names and times are made up.</p>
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
            Connect your SMSPortal or BulkSMS account in Settings and send yourself a test. Your provider bills you directly for the messages you send.
          </p>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <p className={styles.sectionLabel}>Coming soon</p>
          <div className={styles.sectionHead}>
            <h2>Email notifications.</h2>
          </div>
          <p className={styles.sectionIntro}>
            Booking confirmations, changes and reminders by email for your customers, and new booking alerts for you, sent under your shop’s name.
          </p>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
