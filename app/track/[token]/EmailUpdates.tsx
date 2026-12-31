"use client"

// "Get updates by email" on the booking tracking page. Shown only while the customer has no address on file.

import { useState } from "react"
import { saveTrackingEmail } from "./email-actions"
import styles from "./booking.module.css"

export function EmailUpdates({ token }: { token: string }) {
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [saved, setSaved] = useState(false)

  return (
    <section className={styles.card}>
      <h2 className={styles.h2}>Updates by email</h2>
      {saved ? (
        <p role="status" className={styles.sub} style={{ margin: 0 }}>Saved. We&rsquo;ll email you about your bookings.</p>
      ) : (
        <form
          style={{ display: "grid", gap: 10 }}
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError("")
            const res = await saveTrackingEmail(token, email).catch(() => ({ ok: false as const, error: "No connection. Try again." }))
            setBusy(false)
            if (res.ok) setSaved(true)
            else setError(res.error)
          }}
        >
          <input
            type="email"
            required
            maxLength={254}
            aria-label="Email address"
            placeholder="Your email address"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: "100%", boxSizing: "border-box", minHeight: 46, padding: "0 12px", border: "1px solid #94a3b8", borderRadius: 10, font: "inherit", background: "#fff", color: "#0f172a" }}
          />
          {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
          <button type="submit" disabled={busy} className={`${styles.btn} ${styles.btnPrimary}`}>{busy ? "Saving…" : "Email me updates"}</button>
        </form>
      )}
    </section>
  )
}
