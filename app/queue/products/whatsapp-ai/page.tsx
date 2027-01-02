import type { Metadata } from "next"
import "../../../auth/theme.css"
import styles from "../../demo.module.css"
import hero from "../../liveHero.module.css"
import own from "../../industries.module.css"
import { QueueNav } from "../../QueueNav"
import { QueueFooter } from "../../QueueFooter"
import { IndustryProvider } from "../../IndustryContext"
import { ChatDemo } from "../../ChatDemo"
import { AiKeyDemo } from "../../AiKeyDemo"

export const metadata: Metadata = {
  title: "ZozoQueue WhatsApp & AI — bookings in chat, with your own AI",
  description: "Customers book on WhatsApp. On the Business plan, add your own Claude or OpenAI key so the assistant understands everyday sentences.",
}

export default function WhatsAppAiPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="products" />

      <section className={`${styles.flow} ${hero.hero}`}>
        <div className={hero.inner}>
          <h1 className={hero.title}>Book on WhatsApp, in your customer’s own words.</h1>
          <p className={hero.lead}>
            Customers book, reschedule and cancel in a WhatsApp chat. Add your own AI, and the assistant understands everyday sentences.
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

      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h2>Or just say it. 🎙️</h2>
          </div>
          <p className={styles.sectionIntro}>
            Customers can send a voice note of up to 90 seconds to book or join the queue. The assistant replies with what it heard, and a spoken “yes” never confirms a payment or cancellation. Switch it on in WhatsApp settings, on the AI tab. With your own AI key, voice notes need OpenAI.
          </p>
        </div>
      </section>

      <section className={styles.flow}>
        <div className={styles.wrapWide}>
          <p className={styles.sectionLabel}>Business plan</p>
          <div className={styles.sectionHead}>
            <h2>Bring your own AI.</h2>
          </div>
          <p className={styles.sectionIntro}>
            Add your own Claude (Anthropic) or OpenAI key and set a monthly spending limit in rand. You pay your AI provider directly, and when the AI is off or paused, customers get the standard menu.
          </p>
          <IndustryProvider locked>
            <AiKeyDemo />
          </IndustryProvider>
        </div>
      </section>

      <QueueFooter />
    </div>
  )
}
