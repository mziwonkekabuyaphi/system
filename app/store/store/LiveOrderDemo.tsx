"use client"

// app/store/LiveOrderDemo.tsx
//
// The little working "order board" in the hero. A demo, not live data, but it uses the same steps and button labels as
// the real board (app/admin/orders/types.ts, nextOrderStep): a new order waits for Accept when the shop doesn't
// auto-accept, then Start preparing, Mark ready, and then Mark collected (collection), Mark served (dine-in) or
// Out for delivery then Mark delivered (delivery). The customer is told on WhatsApp as each step happens.

import { useState } from "react"
import styles from "./store.module.css"

type Stage = "awaiting" | "placed" | "preparing" | "ready" | "out" | "done"
type Fulfilment = "collection" | "delivery" | "dine_in"
interface Order { id: string; items: string; meta: string; fulfilment: Fulfilment; stage: Stage }

const START: Order[] = [
  { id: "O-000124", items: "2 × Chicken wrap, 1 × Chips", meta: "Collection · paid with Passport · R148", fulfilment: "collection", stage: "awaiting" },
  { id: "O-000125", items: "6 × Castle Lager 440ml", meta: "Delivery to Sea Point · card · R214", fulfilment: "delivery", stage: "preparing" },
  { id: "O-000126", items: "1 × Burger and chips", meta: "Dine-in · Table 7 · cash · R92", fulfilment: "dine_in", stage: "ready" },
]

const LABEL: Record<Stage, string> = { awaiting: "Waiting for you", placed: "New", preparing: "Preparing", ready: "Ready", out: "Out for delivery", done: "Done" }

function nextStep(o: Order): { to: Stage; label: string; told: string } | null {
  switch (o.stage) {
    case "awaiting": return { to: "preparing", label: "Accept", told: "Your order is accepted and being prepared." }
    case "placed": return { to: "preparing", label: "Start preparing", told: "We’re preparing your order." }
    case "preparing": return { to: "ready", label: "Mark ready", told: "Your order is ready." }
    case "ready":
      if (o.fulfilment === "delivery") return { to: "out", label: "Out for delivery", told: "Your order is out for delivery." }
      return { to: "done", label: o.fulfilment === "dine_in" ? "Mark served" : "Mark collected", told: "Thanks! Enjoy your order." }
    case "out": return { to: "done", label: "Mark delivered", told: "Delivered. Enjoy!" }
    default: return null
  }
}

export function LiveOrderDemo() {
  const [orders, setOrders] = useState<Order[]>(START)
  const [sent, setSent] = useState<{ id: string; text: string } | null>(null)

  const advance = (id: string) => {
    const o = orders.find((x) => x.id === id)
    const step = o && nextStep(o)
    if (!o || !step) return
    setOrders((os) => os.map((x) => (x.id === id ? { ...x, stage: step.to } : x)))
    setSent({ id, text: step.told })
  }
  const waiting = orders.filter((o) => o.stage !== "done").length

  return (
    <div className={styles.board} role="group" aria-label="Interactive demo of the WhatsApp Online Store order board">
      <div className={styles.boardTop}>
        <div className={styles.boardTitle}>Orders today<small>{waiting} open · board refreshes by itself</small></div>
        <span className={styles.live}><i /> LIVE</span>
      </div>

      <div className={styles.orders}>
        {orders.map((o) => {
          const step = nextStep(o)
          return (
            <div key={o.id} className={styles.order} data-s={o.stage}>
              <div className={styles.orderTop}><b>{o.id}</b><span className={styles.tag}>{LABEL[o.stage]}</span></div>
              <div className={styles.orderItems}>{o.items}</div>
              <div className={styles.orderMeta}>{o.meta}</div>
              {step && <button type="button" className={styles.orderBtn} onClick={() => advance(o.id)}>{step.label}</button>}
            </div>
          )
        })}
      </div>

      <div className={styles.sent} aria-live="polite">
        <div>
          <b>{sent ? `WHATSAPP SENT TO THE CUSTOMER (${sent.id})` : "WHATSAPP UPDATES"}</b>
          {sent ? sent.text : "Press a button above. The customer is told on WhatsApp at each step."}
        </div>
      </div>
      <div className={styles.demoNote}>DEMO · MOVE AN ORDER ALONG</div>
    </div>
  )
}
