import styles from "./track.module.css"

export default function TrackNotFound() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.headline}>Link not found</h1>
        <p className={styles.sub}>This tracking link isn&rsquo;t valid. Check the latest WhatsApp message from the shop, or message them directly.</p>
      </div>
    </main>
  )
}
