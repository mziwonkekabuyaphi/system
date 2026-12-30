// app/platform/pricing/PricingEditor.tsx
"use client"

import { useState, useTransition, type ReactNode } from "react"

import { PLATFORM_CARD } from "@/components/platform/PageHeader"
import { ADDON_UNIT_SUFFIX, EVENT_ADDONS, ORDER_ADDONS, type AddonSpec } from "@/lib/services/addons"
import { updateAddonRates, updateBookingQueuePlan, updateEventPlan, updateEventRates, updateFreePlan, updateOrderPlan, updateOrderRates, updateShishaPlan, updateShishaRates, updateStaffRates } from "./actions"

export type PlanRow = {
  key: string
  name: string
  priceRands: string
  includedStaff: string
  extraStaffRands: string
  staffLimit: string
  visitsPerStaff: string
  perVisitRands: string
  visitLimit: string
  updatedAt: string | null
}
export type StaffRates = { staff: string; payroll: string; shifts: string }
export type ShishaRates = { sessionFee: string; refillFee: string }
export type OrderRates = { monthlyFee: string; includedOrders: string; perOrderFee: string }
export type OrderPlanRow = { key: string; name: string; monthlyFee: string; includedOrders: string; perOrderFee: string; includedStaff: string; includedAddons: string[] }
export type EventPlanRow = { key: string; name: string; monthlyFee: string; includedTickets: string; perTicketFee: string; includedStaff: string; includedAddons: string[] }
export type EventRates = { ticketFee: string }
export type AddonRates = { stock_take: string; barcode_labels: string; box_office: string; vvip: string }

type Msg = { ok: boolean; text: string } | null

const inputCls = "w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm tabular-nums focus:border-stone-500 focus:outline-none"
const btn = "rounded-lg bg-stone-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"

const fmt = (s: string) => {
  const n = Number(s)
  return Number.isFinite(n) && s !== "" ? `R${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}` : "—"
}

function Field({ label, hint, prefix, suffix, value, onChange, placeholder }: {
  label: string
  hint?: string
  prefix?: string
  suffix?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-stone-600">{label}</span>
      <span className="flex items-center gap-1.5">
        {prefix && <span className="text-sm text-stone-500">{prefix}</span>}
        <input className={inputCls} inputMode="decimal" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        {suffix && <span className="whitespace-nowrap text-xs text-stone-500">{suffix}</span>}
      </span>
      {hint && <span className="mt-1 block text-[11px] text-stone-400">{hint}</span>}
    </label>
  )
}

function Section({ title, blurb, children }: { title: string; blurb: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-stone-800">{title}</h2>
        <p className="text-xs text-stone-500">{blurb}</p>
      </div>
      {children}
    </section>
  )
}

function SaveBar({ busy, msg, onSave, label = "Save prices" }: { busy: boolean; msg: Msg; onSave: () => void; label?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3">
      <button type="button" className={btn} disabled={busy} onClick={onSave}>{busy ? "Saving…" : label}</button>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  )
}

/** Runs a save action and turns its result into a message. */
function useSave() {
  const [busy, start] = useTransition()
  const [msg, setMsg] = useState<Msg>(null)
  const run = (fn: () => Promise<{ success: true } | { success: false; error: string }>) => {
    setMsg(null)
    start(async () => {
      const res = await fn()
      setMsg(res.success ? { ok: true, text: "Saved. New prices apply to future billing." } : { ok: false, text: res.error })
    })
  }
  return { busy, msg, run }
}

// ── Booking & Queue ──────────────────────────────────────────────────────────

function PaidPlanCard({ plan }: { plan: PlanRow }) {
  const [v, setV] = useState(plan)
  const { busy, msg, run } = useSave()
  const set = (k: keyof PlanRow) => (val: string) => setV((cur) => ({ ...cur, [k]: val }))

  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-stone-900">{plan.name}</h3>
        <p className="text-xs text-stone-400">Now {fmt(plan.priceRands)} / month</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly price" prefix="R" value={v.priceRands} onChange={set("priceRands")} suffix="/ month" />
        <Field label="Staff included" value={v.includedStaff} onChange={set("includedStaff")} suffix="staff" />
        <Field label="Price per extra staff" prefix="R" value={v.extraStaffRands} onChange={set("extraStaffRands")} suffix="/ month" />
        <Field label="Staff limit" value={v.staffLimit} onChange={set("staffLimit")} placeholder="No limit" hint="Leave blank for no limit." />
        <Field label="Visits included per staff" value={v.visitsPerStaff} onChange={set("visitsPerStaff")} suffix="/ month" />
        <Field label="Price per extra visit" prefix="R" value={v.perVisitRands} onChange={set("perVisitRands")} suffix="/ visit" hint="Charged once a shop passes its included visits." />
      </div>
      <SaveBar
        busy={busy}
        msg={msg}
        onSave={() =>
          run(() =>
            updateBookingQueuePlan({
              key: plan.key,
              priceRands: v.priceRands,
              includedStaff: v.includedStaff,
              extraStaffRands: v.extraStaffRands,
              staffLimit: v.staffLimit,
              visitsPerStaff: v.visitsPerStaff,
              perVisitRands: v.perVisitRands,
            }),
          )
        }
      />
    </div>
  )
}

function FreePlanCard({ plan }: { plan: PlanRow }) {
  const [visitLimit, setVisitLimit] = useState(plan.visitLimit)
  const [includedStaff, setIncludedStaff] = useState(plan.includedStaff)
  const { busy, msg, run } = useSave()

  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-stone-900">{plan.name} <span className="text-xs font-normal text-stone-400">(free plan)</span></h3>
        <p className="text-xs text-stone-400">R0, always</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Free visits, once off" value={visitLimit} onChange={setVisitLimit} suffix="visits" hint="Once used up, the shop is blocked until it upgrades." />
        <Field label="Staff included" value={includedStaff} onChange={setIncludedStaff} suffix="staff" />
      </div>
      <SaveBar busy={busy} msg={msg} label="Save" onSave={() => run(() => updateFreePlan({ visitLimit, includedStaff }))} />
    </div>
  )
}

// ── Staff Management ─────────────────────────────────────────────────────────

function StaffCard({ rates }: { rates: StaffRates }) {
  const [v, setV] = useState(rates)
  const { busy, msg, run } = useSave()
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Staff Management" prefix="R" value={v.staff} onChange={(x) => setV({ ...v, staff: x })} suffix="per staff / month" hint="Billed on Staff alone, Shisha, Orders and Events. Booking & Queue already include staff in their plan." />
        <Field label="Payroll add-on" prefix="R" value={v.payroll} onChange={(x) => setV({ ...v, payroll: x })} suffix="per staff / month" />
        <Field label="Shifts add-on" prefix="R" value={v.shifts} onChange={(x) => setV({ ...v, shifts: x })} suffix="per staff / month" />
      </div>
      <p className="text-[11px] text-stone-400">Today the monthly invoice run only bills the Staff Management fee. The Payroll and Shifts fees are saved here for when those get billed.</p>
      <SaveBar busy={busy} msg={msg} onSave={() => run(() => updateStaffRates(v))} />
    </div>
  )
}

// ── Order Management ─────────────────────────────────────────────────────────

/** One price field per add-on, labelled with how it is charged (per month / per ticket / per table). */
function AddonFields({ specs, values, onChange, blurb, notes = {} }: { specs: readonly AddonSpec[]; values: AddonRates; onChange: (k: keyof AddonRates, v: string) => void; blurb: string; notes?: Record<string, string> }) {
  return (
    <div className="space-y-3 border-t border-stone-100 pt-4">
      <div>
        <h4 className="text-xs font-semibold text-stone-700">Add-ons</h4>
        <p className="text-[11px] text-stone-400">{blurb}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {specs.map((i) => (
          <Field key={i.key} label={i.label} prefix="R" value={values[i.key as keyof AddonRates]} onChange={(x) => onChange(i.key as keyof AddonRates, x)} suffix={ADDON_UNIT_SUFFIX[i.unit]} hint={notes[i.key]} />
        ))}
      </div>
    </div>
  )
}

function OrderCard({ rates, addons }: { rates: OrderRates; addons: AddonRates }) {
  const [v, setV] = useState(rates)
  const [a, setA] = useState(addons)
  const { busy, msg, run } = useSave()
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Monthly fee" prefix="R" value={v.monthlyFee} onChange={(x) => setV({ ...v, monthlyFee: x })} suffix="/ month" />
        <Field label="Orders included" value={v.includedOrders} onChange={(x) => setV({ ...v, includedOrders: x })} suffix="orders / month" hint="Completed or collected orders." />
        <Field label="Price per extra order" prefix="R" value={v.perOrderFee} onChange={(x) => setV({ ...v, perOrderFee: x })} suffix="/ order" hint="Charged once a shop passes its included orders." />
      </div>
      <AddonFields
        specs={ORDER_ADDONS}
        blurb="A flat monthly fee, charged only while the add-on and Order Management are both switched on. Set R0 to give an add-on away."
        notes={{ barcode_labels: "The feature is still a placeholder screen in the shop admin." }}
        values={a}
        onChange={(k, x) => setA({ ...a, [k]: x })}
      />
      <p className="text-[11px] text-stone-400">Staff are billed on top at the per-staff rate under Staff Management.</p>
      <SaveBar
        busy={busy}
        msg={msg}
        onSave={() =>
          run(async () => {
            const first = await updateOrderRates(v)
            if (!first.success) return first
            return updateAddonRates({ stock_take: a.stock_take, barcode_labels: a.barcode_labels })
          })
        }
      />
    </div>
  )
}

/** A paid Order plan above Standard (Plus, Pro): its own fee, included orders, included staff and give-away add-ons. */
function OrderPlanCard({ plan }: { plan: OrderPlanRow }) {
  const [v, setV] = useState(plan)
  const { busy, msg, run } = useSave()
  const toggle = (key: string) => setV({ ...v, includedAddons: v.includedAddons.includes(key) ? v.includedAddons.filter((k) => k !== key) : [...v.includedAddons, key] })
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <h3 className="text-sm font-semibold text-stone-900">{plan.name}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly fee" prefix="R" value={v.monthlyFee} onChange={(x) => setV({ ...v, monthlyFee: x })} suffix="/ month" />
        <Field label="Orders included" value={v.includedOrders} onChange={(x) => setV({ ...v, includedOrders: x })} suffix="orders / month" />
        <Field label="Price per extra order" prefix="R" value={v.perOrderFee} onChange={(x) => setV({ ...v, perOrderFee: x })} suffix="/ order" />
        <Field label="Staff included" value={v.includedStaff} onChange={(x) => setV({ ...v, includedStaff: x })} suffix="staff" hint="Not charged the per-staff rate. Any beyond this are." />
      </div>
      <div className="space-y-1.5 border-t border-stone-100 pt-3">
        <h4 className="text-xs font-semibold text-stone-700">Add-ons given away</h4>
        {ORDER_ADDONS.map((a) => (
          <label key={a.key} className="flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={v.includedAddons.includes(a.key)} onChange={() => toggle(a.key)} />
            {a.label}
          </label>
        ))}
      </div>
      <SaveBar
        busy={busy}
        msg={msg}
        label={`Save ${plan.name}`}
        onSave={() => run(() => updateOrderPlan({ key: plan.key, monthlyFee: v.monthlyFee, includedOrders: v.includedOrders, perOrderFee: v.perOrderFee, includedStaff: v.includedStaff, includedAddons: v.includedAddons }))}
      />
    </div>
  )
}

// ── Event Management ─────────────────────────────────────────────────────────

/** A paid Event plan above Standard (Plus, Pro): monthly fee, tickets included, extra-ticket price, included staff, add-ons given away. */
function EventPlanCard({ plan }: { plan: EventPlanRow }) {
  const [v, setV] = useState(plan)
  const { busy, msg, run } = useSave()
  const toggle = (key: string) => setV({ ...v, includedAddons: v.includedAddons.includes(key) ? v.includedAddons.filter((k) => k !== key) : [...v.includedAddons, key] })
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <h3 className="text-sm font-semibold text-stone-900">{plan.name}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly fee" prefix="R" value={v.monthlyFee} onChange={(x) => setV({ ...v, monthlyFee: x })} suffix="/ month" hint="Charged even in a month with no sales, while Events is switched on." />
        <Field label="Tickets included" value={v.includedTickets} onChange={(x) => setV({ ...v, includedTickets: x })} suffix="tickets / month" hint="Free and complimentary tickets count too." />
        <Field label="Price per extra ticket" prefix="R" value={v.perTicketFee} onChange={(x) => setV({ ...v, perTicketFee: x })} suffix="/ ticket" />
        <Field label="Staff included" value={v.includedStaff} onChange={(x) => setV({ ...v, includedStaff: x })} suffix="staff" hint="Not charged the per-staff rate. Any beyond this are." />
      </div>
      <div className="space-y-1.5 border-t border-stone-100 pt-3">
        <h4 className="text-xs font-semibold text-stone-700">Add-ons given away</h4>
        {EVENT_ADDONS.map((a) => (
          <label key={a.key} className="flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={v.includedAddons.includes(a.key)} onChange={() => toggle(a.key)} />
            {a.label}
          </label>
        ))}
      </div>
      <SaveBar
        busy={busy}
        msg={msg}
        label={`Save ${plan.name}`}
        onSave={() => run(() => updateEventPlan({ key: plan.key, monthlyFee: v.monthlyFee, includedTickets: v.includedTickets, perTicketFee: v.perTicketFee, includedStaff: v.includedStaff, includedAddons: v.includedAddons }))}
      />
    </div>
  )
}

function EventCard({ rates, addons }: { rates: EventRates; addons: AddonRates }) {
  const [v, setV] = useState(rates)
  const [a, setA] = useState(addons)
  const { busy, msg, run } = useSave()
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fee per ticket sold" prefix="R" value={v.ticketFee} onChange={(x) => setV({ ticketFee: x })} suffix="per ticket" hint="Issued and used tickets. Cancelled and refunded tickets are free." />
      </div>
      <AddonFields
        specs={EVENT_ADDONS}
        blurb="Charged on usage, on top of the fee per ticket above: Box office per ticket sold at the box office, Tables and Tabs per table booked. Set R0 to give one away."
        notes={{ box_office: "Only tickets sold through the box office. Online tickets don't pay this.", vvip: "One booking = one table. Cancelled bookings are free." }}
        values={a}
        onChange={(k, x) => setA({ ...a, [k]: x })}
      />
      <p className="text-[11px] text-stone-400">Standard has no monthly fee. Staff are billed on top at the per-staff rate under Staff Management.</p>
      <SaveBar
        busy={busy}
        msg={msg}
        onSave={() =>
          run(async () => {
            const first = await updateEventRates(v)
            if (!first.success) return first
            return updateAddonRates({ box_office: a.box_office, vvip: a.vvip })
          })
        }
      />
    </div>
  )
}

// ── Shisha ───────────────────────────────────────────────────────────────────

function ShishaCard({ rates }: { rates: ShishaRates }) {
  const [v, setV] = useState(rates)
  const { busy, msg, run } = useSave()
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fee per session" prefix="R" value={v.sessionFee} onChange={(x) => setV({ ...v, sessionFee: x })} suffix="per session" hint="Charged when a shisha session starts." />
        <Field label="Fee per refill" prefix="R" value={v.refillFee} onChange={(x) => setV({ ...v, refillFee: x })} suffix="per refill" hint="Charged each time a session is refilled." />
      </div>
      <p className="text-[11px] text-stone-400">Sessions and refills already recorded keep the fee they were recorded at.</p>
      <SaveBar busy={busy} msg={msg} onSave={() => run(() => updateShishaRates(v))} />
    </div>
  )
}

export type ShishaPlanRow = { key: string; name: string; isPayAsYouGo: boolean; billingPeriod: string; price: string; includedStaff: string; extraStaffPrice: string; includedUses: string; sessionOverage: string; refillOverage: string; hookahLimit: string; unlimitedStaff: boolean; isActive: boolean }

function ShishaPlanCard({ plan }: { plan: ShishaPlanRow }) {
  const [v, setV] = useState(plan)
  const { busy, msg, run } = useSave()
  const yearly = v.billingPeriod === "year"
  const set = (k: Exclude<keyof ShishaPlanRow, "unlimitedStaff" | "isActive" | "isPayAsYouGo">) => (x: string) => setV({ ...v, [k]: x })
  return (
    <div className={`${PLATFORM_CARD} space-y-4 p-5`}>
      <h3 className="text-sm font-semibold text-stone-900">{plan.name}</h3>
      {!plan.isPayAsYouGo && (
        <label className="block text-xs text-stone-700">Billed{" "}
          <select value={v.billingPeriod} onChange={(x) => set("billingPeriod")(x.target.value)} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-sm">
            <option value="month">Monthly</option>
            <option value="year">Yearly licence</option>
          </select>
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {!plan.isPayAsYouGo && <Field label={yearly ? "Licence fee" : "Monthly fee"} prefix="R" value={v.price} onChange={set("price")} suffix={yearly ? "/ year" : "/ month"} />}
        {!plan.isPayAsYouGo && <Field label="Hookah limit" value={v.hookahLimit} onChange={set("hookahLimit")} suffix="hookahs" hint="Leave empty for no limit." />}
        {!v.unlimitedStaff && <Field label="Staff included" value={v.includedStaff} onChange={set("includedStaff")} suffix="staff" hint={plan.isPayAsYouGo ? "Extra staff pay the Staff Management rate." : undefined} />}
        {!plan.isPayAsYouGo && !v.unlimitedStaff && <Field label="Extra staff" prefix="R" value={v.extraStaffPrice} onChange={set("extraStaffPrice")} suffix="per staff / month" />}
        {!plan.isPayAsYouGo && !yearly && <>
          <Field label="Sessions and refills included" value={v.includedUses} onChange={set("includedUses")} suffix="/ month" />
          <Field label="Price per extra session" prefix="R" value={v.sessionOverage} onChange={set("sessionOverage")} />
          <Field label="Price per extra refill" prefix="R" value={v.refillOverage} onChange={set("refillOverage")} />
        </>}
      </div>
      {!plan.isPayAsYouGo && (["unlimitedStaff", "isActive"] as const).map((k) => (
        <label key={k} className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={v[k]} onChange={(x) => setV({ ...v, [k]: x.target.checked })} />
          {k === "isActive" ? "On sale" : "Unlimited staff"}
        </label>
      ))}
      <SaveBar busy={busy} msg={msg} label={`Save ${plan.name}`} onSave={() => run(() => updateShishaPlan(v))} />
    </div>
  )
}

export function PricingEditor({ shishaPlans, plans, staff, shisha, orders, orderPlans, events, eventPlans, addons }: { plans: PlanRow[]; staff: StaffRates; shisha: ShishaRates; orders: OrderRates; orderPlans: OrderPlanRow[]; events: EventRates; eventPlans: EventPlanRow[]; addons: AddonRates; shishaPlans: ShishaPlanRow[] }) {
  const free = plans.find((p) => p.key === "free")
  const paid = plans.filter((p) => p.key !== "free")

  return (
    <div className="space-y-8">
      <Section title="Booking & Queue" blurb="Monthly plans. A shop pays the monthly price, plus extra staff and extra visits beyond what's included.">
        <div className="grid gap-4 lg:grid-cols-2">
          {paid.map((p) => <PaidPlanCard key={p.key} plan={p} />)}
        </div>
        {free && <FreePlanCard plan={free} />}
      </Section>

      <Section title="Order Management" blurb="A monthly fee that includes some orders, then a price per extra order. Add-ons are priced below.">
        <OrderCard rates={orders} addons={addons} />
      </Section>

      <Section title="Order Management plans" blurb="Plus and Pro, for bigger shops. The card above is the Standard plan every shop is on until you assign another one on Modules & add-ons.">
        <div className="grid gap-4 lg:grid-cols-2">
          {orderPlans.map((p) => <OrderPlanCard key={p.key} plan={p} />)}
        </div>
        {orderPlans.length === 0 && <p className="text-xs text-stone-500">No Plus or Pro plan yet. Run the order billing plans migration first.</p>}
      </Section>

      <Section title="Event Management" blurb="Pay-as-you-go: a fee for each ticket sold, plus a fee per box-office ticket and per table booked. No monthly fee.">
        <EventCard rates={events} addons={addons} />
      </Section>

      <Section title="Event Management plans" blurb="Plus and Pro, for busier venues. The card above is the Standard plan every shop is on until you assign another one on Modules & add-ons.">
        <div className="grid gap-4 lg:grid-cols-2">
          {eventPlans.map((p) => <EventPlanCard key={p.key} plan={p} />)}
        </div>
        {eventPlans.length === 0 && <p className="text-xs text-stone-500">No Plus or Pro plan yet. Run the event billing plans migration first.</p>}
      </Section>

      <Section title="Staff Management" blurb="Per active staff member, per month. Applies to Staff on its own, Shisha, Orders and Events. Booking & Queue include staff in their plan instead.">
        <StaffCard rates={staff} />
      </Section>

      <Section title="Shisha" blurb="Pay-as-you-go: a fee for each session and each refill. Plans can be billed monthly or yearly.">
        <ShishaCard rates={shisha} />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {shishaPlans.map((p) => <ShishaPlanCard key={p.key} plan={p} />)}
        </div>
      </Section>
    </div>
  )
}
