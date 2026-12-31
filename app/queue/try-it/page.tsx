import "../../auth/theme.css"
import styles from "../demo.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"
import { TryBot } from "./TryBot"

export const metadata = {
  title: "Try the ZozoQueue WhatsApp bot",
  description: "Chat with a sample shop's WhatsApp bot: book a time or join the queue.",
}

export default function TryItPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="try" />
      <section>
        <div className={styles.wrapWide}>
          <div className={styles.sectionHead}>
            <h1>Try the bot your customers will chat to.</h1>
          </div>
          <TryBot />
        </div>
      </section>
      <QueueFooter />
    </div>
  )
}
