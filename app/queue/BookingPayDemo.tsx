"use client"

// app/queue/BookingPayDemo.tsx
//
// How paying for a booking works today: full price, a 15-minute hold, optional approval.
// Keep in step with lib/services/booking.ts and lib/payments/settle.ts. No real payment is taken.
import { useState } from "react"
import { IndustryProvider, useIndustry } from "./IndustryContext"
import s from "./liveExtras.module.css"
import { PhoneFrame } from "./PhoneFrame"

function Chat() {
  const { industry } = useIndustry()
  const { name, price } = industry.chat.menu[2]
  const [approval, setApproval] = useState(false)
  const [end, setEnd] = useState<"waiting" | "paid" | "expired">("waiting")

  return (
    <div className={s.pair}>
      <div className={s.card}>
        <span className={s.cardTitle}>Booking rules</span>
        <span className={s.cardSub}>An example booking: {name} at R{price}.</span>
        <button type="button" className={s.switchRow} role="switch" aria-checked={approval} onClick={() => { setApproval(!approval); setEnd("waiting") }}>
          <span className={s.switchBox} data-on={approval} aria-hidden="true"><i /></span>
          <span>
            <span className={s.optTitle}>Require approval</span>
            <span className={s.optText}>They pay first, then you approve.</span>
          </span>
        </button>
        <span className={s.group}>What the customer does</span>
        <div className={s.row}>
          <button type="button" className={s.pill} aria-pressed={end === "paid"} onClick={() => setEnd("paid")}>Pays in time</button>
          <button type="button" className={s.pill} aria-pressed={end === "expired"} onClick={() => setEnd("expired")}>Doesn’t pay</button>
          <button type="button" className={s.pill} aria-pressed={end === "waiting"} onClick={() => setEnd("waiting")}>Start again</button>
        </div>
      </div>

      <div className={s.phoneWrap}>
        <PhoneFrame title={industry.shop} initial={industry.initial}>
          <div className={s.chat} aria-live="polite">
            <span className={`${s.bubble} ${s.me}`}>Please book {name} for Saturday at 10:30</span>
            <span className={s.bubble}>Almost done! 💳 Total: R{price}. Pay to confirm your booking. We’re holding this time for you for 15 minutes.</span>
            {end === "waiting" && <button type="button" className={s.chipBtn} onClick={() => setEnd("paid")}>Pay now (demo)</button>}
            {end === "paid" && (
              <span className={`${s.bubble} ${approval ? "" : s.ok}`}>
                {approval ? "Payment received. We’ll message you once the shop confirms." : "✓ Payment received. Your booking is confirmed."}
              </span>
            )}
            {end === "expired" && <span className={`${s.bubble} ${s.system}`}>15 minutes pass. The time is released.</span>}
          </div>
        </PhoneFrame>
        <span className={s.fine}>An example chat with made-up names and prices.</span>
      </div>
    </div>
  )
}

export function BookingPayDemo() {
  return (
    <IndustryProvider locked>
      <Chat />
    </IndustryProvider>
  )
}
