"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { formatMoney } from "@/app/admin/events/format"
import { loadTill, lockBoxOffice, sellAtTill, showSale, unlockBoxOffice } from "./actions"
import type { PayMethod, Sold, Till } from "./types"

const POLL_MS = 20_000
const METHODS: Array<{ value: PayMethod; label: string }> = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "eft", label: "EFT" },
]
const LABEL: Record<string, string> = { cash: "Cash", card: "Card", eft: "EFT", free: "Free" }

export function BoxOfficeScreen({ slug, home, initial, idleSeconds }: { slug: string; home: string; initial: Till | null; idleSeconds: number }) {
  const [till, setTill] = useState(initial)
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [eventId, setEventId] = useState("")
  const [tierId, setTierId] = useState("")
  const [qty, setQty] = useState(1)
  const [method, setMethod] = useState<PayMethod>("cash")
  const [cash, setCash] = useState("")
  const [phone, setPhone] = useState("")
  const [receipt, setReceipt] = useState<(Extract<Sold, { ok: true }> & { change: number }) | null>(null)
  // One key per basket: a retry after a dropped connection can't sell twice.
  const key = useRef("")
  const busyRef = useRef(false)
  const touchedAt = useRef(0)
  const usedSinceLoad = useRef(false)

  const open = till !== null

  const lockScreen = useCallback((message: string) => {
    setTill(null)
    setReceipt(null)
    setPin("")
    setPhone("")
    setCash("")
    setError(message)
  }, [])

  const refused = useCallback(
    (res: { error: string; signedOut?: boolean; locked?: boolean }) => {
      if (res.signedOut) window.location.replace(home)
      else if (res.locked) lockScreen(res.error)
      else setError(res.error)
    },
    [home, lockScreen],
  )

  const refresh = useCallback(
    async (active: boolean) => {
      try {
        const res = await loadTill(slug, active)
        if (res.ok) setTill((t) => (t ? res.till : t))
        else refused(res)
      } catch {
        setError("Couldn't reach the server. Numbers may be out of date.")
      }
    },
    [slug, refused],
  )

  // Lock after a few minutes without a touch. The server enforces the same limit on its own.
  useEffect(() => {
    if (!open) return
    touchedAt.current = Date.now()
    const touched = () => {
      touchedAt.current = Date.now()
      usedSinceLoad.current = true
    }
    const idle = () => Date.now() - touchedAt.current >= idleSeconds * 1000
    const lock = () => {
      lockScreen("Locked because it wasn't being used.")
      void lockBoxOffice(slug).catch(() => {})
    }
    const tick = setInterval(() => {
      if (idle()) lock()
    }, 1000)
    const poll = setInterval(() => {
      if (document.visibilityState !== "visible" || busyRef.current || idle()) return
      const active = usedSinceLoad.current
      usedSinceLoad.current = false
      void refresh(active)
    }, POLL_MS)
    const back = () => {
      if (document.visibilityState === "visible" && idle()) lock()
    }
    window.addEventListener("pointerdown", touched)
    window.addEventListener("keydown", touched)
    document.addEventListener("visibilitychange", back)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
      window.removeEventListener("pointerdown", touched)
      window.removeEventListener("keydown", touched)
      document.removeEventListener("visibilitychange", back)
    }
  }, [open, idleSeconds, slug, lockScreen, refresh])

  async function run(work: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError("")
    try {
      await work()
    } catch {
      setError("Couldn't reach the server. Check your connection, then check your sales before selling again.")
    }
    busyRef.current = false
    setBusy(false)
  }

  const unlock = () =>
    run(async () => {
      const res = await unlockBoxOffice(slug, pin)
      setPin("")
      if (!res.ok) return refused(res)
      const next = await loadTill(slug, true)
      if (next.ok) setTill(next.till)
      else refused(next)
    })

  if (!till) {
    return (
      <form
        className="st-card"
        onSubmit={(e) => {
          e.preventDefault()
          void unlock()
        }}
      >
        <h2>Enter your PIN</h2>
        <p>Use the same PIN you clock in with.</p>
        <input type="password" inputMode="numeric" autoComplete="off" aria-label="Your PIN" value={pin} onChange={(e) => setPin(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy || !pin}>{busy ? "Checking…" : "Unlock"}</button>
      </form>
    )
  }

  const money = (n: number) => formatMoney(n, till.currency)

  if (receipt) {
    return (
      <>
        <div className="st-card">
          <h2>{receipt.total === 0 ? "Done" : `${money(receipt.total)} · ${LABEL[receipt.method] ?? receipt.method}`}</h2>
          {receipt.change > 0 && <p><strong>Give change: {money(receipt.change)}</strong></p>}
          {receipt.slips.length === 0 && <p role="alert">Sold, but the tickets couldn&apos;t be shown. Open the sale from your list.</p>}
          {receipt.slips.some((t) => t.qr) && <p>Let the customer photograph each code. It gets them in at the gate.</p>}
        </div>
        {receipt.slips.map((t, i) => (
          <div key={t.number} className="st-card st-slip">
            <strong>Ticket {i + 1} of {receipt.slips.length}{t.seat ? ` · ${t.seat}` : ""}</strong>
            {/* A data: image drawn on the server. */}
            {t.qr && <img src={t.qr} alt={`QR code for ticket ${t.number}`} />}
            <p>{t.number}{t.admitted ? " · already marked as inside" : ""}</p>
          </div>
        ))}
        <button type="button" className="st-big" onClick={() => setReceipt(null)}>Next customer</button>
      </>
    )
  }

  const event = till.events.find((e) => e.id === eventId) ?? till.events[0] ?? null
  const tier = event?.tiers.find((t) => t.id === tierId) ?? null
  const total = (tier?.price ?? 0) * qty
  const received = cash === "" ? total : Number(cash)
  const short = method === "cash" && total > 0 && !(received >= total)
  const tooMany = tier ? qty > tier.left : false
  const changed = () => {
    key.current = ""
    setError("")
  }

  const sell = () =>
    run(async () => {
      if (!event || !tier) return
      key.current ||= crypto.randomUUID()
      const res = await sellAtTill(slug, { eventId: event.id, ticketTypeId: tier.id, quantity: qty, paymentMethod: method, phone, key: key.current })
      if (!res.ok) {
        refused(res)
        if (!res.locked && !res.signedOut) await refresh(true)
        return
      }
      setReceipt({ ...res, change: res.method === "cash" ? Math.max(received - res.total, 0) : 0 })
      key.current = ""
      setTierId("")
      setQty(1)
      setCash("")
      setPhone("")
      await refresh(true)
    })

  const look = (orderId: string) =>
    run(async () => {
      const res = await showSale(slug, orderId)
      if (res.ok) setReceipt({ ...res, change: 0 })
      else refused(res)
    })

  return (
    <>
      {!event ? (
        <div className="st-card"><p>No events are on sale.</p></div>
      ) : (
        <div className="st-card">
          <select aria-label="Event" value={event.id} onChange={(e) => { setEventId(e.target.value); setTierId(""); setQty(1); changed() }}>
            {till.events.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.when}</option>)}
          </select>
          {event.tiers.length === 0 && <p>No tickets on sale for this event.</p>}
          {event.tiers.map((t) => (
            <button key={t.id} type="button" className="st-plain st-tier" aria-pressed={t.id === tierId} disabled={t.left === 0}
              onClick={() => { setTierId(t.id); setQty(1); changed() }}>
              <span>{t.name}{t.entries > 1 ? ` (${t.entries} entries)` : ""}<small>{t.left === 0 ? "Sold out" : `${t.left} left`}</small></span>
              <span>{t.price === 0 ? "Free" : money(t.price)}</span>
            </button>
          ))}
        </div>
      )}

      {tier && (
        <div className="st-card">
          <div className="st-qty">
            <button type="button" aria-label="One fewer" disabled={qty <= 1} onClick={() => { setQty(qty - 1); setCash(""); changed() }}>−</button>
            <output>{qty}</output>
            <button type="button" aria-label="One more" disabled={qty >= Math.min(tier.left, 50)} onClick={() => { setQty(qty + 1); setCash(""); changed() }}>+</button>
          </div>
          {total > 0 && (
            <div className="st-row" role="group" aria-label="Paying by">
              {METHODS.map((m) => (
                <button key={m.value} type="button" className="st-plain st-pick" aria-pressed={method === m.value} onClick={() => { setMethod(m.value); setCash(""); changed() }}>{m.label}</button>
              ))}
            </div>
          )}
          {method === "cash" && total > 0 && (
            <>
              <input type="number" inputMode="decimal" min={0} aria-label="Cash received" placeholder="Cash received (blank = exact)" value={cash} onChange={(e) => setCash(e.target.value)} />
              {cash !== "" && <p>{short ? `Still owing ${money(total - received)}` : `Change ${money(received - total)}`}</p>}
            </>
          )}
          <input type="tel" aria-label="Customer phone (optional)" placeholder="Customer phone (optional)" value={phone} onChange={(e) => { setPhone(e.target.value); changed() }} />
          {till.admit && <p>These tickets will be marked as already inside.</p>}
          <button type="button" className="st-big" disabled={busy || short || tooMany} onClick={() => void sell()}>
            {busy ? "Selling…" : `Sell ${qty} · ${total === 0 ? "Free" : money(total)}`}
          </button>
        </div>
      )}
      {error && <p role="alert" className="st-card">{error}</p>}

      <div className="st-card">
        <h2>Your sales since 6am</h2>
        <div className="st-counts">
          {METHODS.map((m) => <span key={m.value}><b className="st-money">{money(till.totals[m.value])}</b>{m.label}</span>)}
        </div>
        {till.totals.refunded > 0 && <p>Refunded in admin: {money(till.totals.refunded)}</p>}
        {till.mine.slice(0, 20).map((sale) => (
          <button key={sale.orderId} type="button" className="st-plain st-tier" disabled={busy} onClick={() => void look(sale.orderId)}>
            <span>{sale.label}<small>{sale.at} · {LABEL[sale.method] ?? sale.method}{sale.refunded > 0 ? " · refunded" : ""}</small></span>
            <span>{money(sale.total)}</span>
          </button>
        ))}
      </div>

      <button type="button" className="st-plain" onClick={() => { lockScreen(""); void lockBoxOffice(slug).catch(() => {}) }}>Lock now</button>
    </>
  )
}
