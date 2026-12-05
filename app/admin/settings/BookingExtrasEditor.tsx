// app/admin/settings/BookingExtrasEditor.tsx
"use client"

import { BUNDLE_MAX_SERVICES, BUNDLE_MIN_SERVICES, MAX_BUNDLES, resolveBundle, type SiteBundle } from "@/lib/site/bundles"
import type { BookingEditorFacts } from "@/lib/site/load-site"
import { policyLines } from "@/lib/site/policy"
import { MAX_BEFORE_AFTER, type SiteContent } from "@/lib/site/types"
import { Block, Field, Rows } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Booking & Queue extras" (Booking & Queue template only): book with a team member, wait estimate on each
// service, service combos, before / after pictures, and the booking policy. They use the shop's real services, staff and
// payment rules (`facts`), so what the owner sees here is what customers will be told. Everything typed is cleaned again on
// the server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const warn = (text: string) => <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>

export function BookingExtrasCard({ c, set, facts, uploadPhoto, busy }: {
  c: SiteContent
  set: Setter
  facts: BookingEditorFacts | null
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const fmt = (n: number) => {
    try {
      return new Intl.NumberFormat("en-ZA", { style: "currency", currency: facts?.currency || "ZAR" }).format(n)
    } catch {
      return String(n)
    }
  }

  // ---- combos ------------------------------------------------------------------------------------------------------
  const bundles = c.bundles
  const saveBundles = (next: SiteBundle[]) => set("bundles", [...next].sort((a, b) => a.slot - b.slot))
  const updateBundle = (slot: number, patch: Partial<SiteBundle>) => saveBundles(bundles.map((b) => (b.slot === slot ? { ...b, ...patch } : b)))
  const freeSlot = Array.from({ length: MAX_BUNDLES }, (_, i) => i + 1).find((n) => !bundles.some((b) => b.slot === n))

  // ---- policy preview ----------------------------------------------------------------------------------------------
  const lines = facts?.policy ? policyLines(facts.policy, fmt) : []

  return (
    <SettingsCard title="Booking & Queue extras" description="Built from your real services, team and payment rules, so your page always matches what really happens.">
      <Block
        title="Let customers book with a team member"
        hint="Adds a “Book with …” button under a team member’s card. It opens WhatsApp with “I’d like to book with …”, which your booking assistant understands."
        on={c.show.staffPicker}
        onChange={(v) => flip("staffPicker", v)}
      >
        {facts && !facts.staffChoiceOn && warn("Customers can’t choose a team member yet. Switch on “Allow customers to choose staff” in Booking rules (Staff), or these buttons stay hidden.")}
        {!c.whatsappNumber && warn("Add your WhatsApp number under “Opening hours and address” above, or these buttons stay hidden.")}
        {c.team.length === 0 ? (
          <p className="text-sm text-ink-muted">Add your team under “Team” above, then choose who customers can book with here.</p>
        ) : !facts || facts.staff.length === 0 ? (
          <p className="text-sm text-ink-muted">You have no active staff to link yet. Add them under Staff first.</p>
        ) : (
          <div className="grid gap-2">
            {c.team.map((m, i) => (
              <label key={i} className="grid items-center gap-2 text-sm sm:grid-cols-[1fr_1fr]">
                <span className="font-medium text-ink">{m.name || "Unnamed"}{m.role ? <span className="font-normal text-ink-muted"> · {m.role}</span> : null}</span>
                <select
                  className={inputClass}
                  aria-label={`Who is ${m.name || "this person"} in your staff list?`}
                  value={m.staffId && facts.staff.some((s) => s.id === m.staffId) ? m.staffId : ""}
                  onChange={(e) => set("team", c.team.map((x, j) => (j === i ? { ...x, staffId: e.target.value } : x)))}
                >
                  <option value="">No booking button</option>
                  {facts.staff.map((s) => <option key={s.id} value={s.id}>Book with {s.name}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
        <p className="text-xs text-ink-muted">Only people you link here get a button, and only while “Team” is switched on. The booking assistant uses the name from your staff list.</p>
      </Block>

      <Block
        title="Wait estimate on each service"
        hint="Under each service: “Join now: about 20 min wait, done in about 50 min”. The wait comes from your live queue and the time from that service’s length. Needs the Queue module."
        on={c.show.serviceEstimates}
        onChange={(v) => flip("serviceEstimates", v)}
      />

      <Block
        title="Service combos"
        hint={`Group ${BUNDLE_MIN_SERVICES} to ${BUNDLE_MAX_SERVICES} of your services into a combo such as “Cut + Beard”. Up to ${MAX_BUNDLES} combos.`}
        on={c.show.bundles}
        onChange={(v) => flip("bundles", v)}
      >
        {!facts || facts.services.length < BUNDLE_MIN_SERVICES ? (
          <p className="text-sm text-ink-muted">Add at least {BUNDLE_MIN_SERVICES} services first.</p>
        ) : (
          <>
            {bundles.map((b) => {
              const resolved = resolveBundle(b, facts.services)
              const gone = b.serviceIds.some((id) => !facts.services.some((s) => s.id === id))
              const n = b.serviceIds.length
              return (
                <fieldset key={b.slot} className="grid gap-3 rounded-xl border border-line bg-white p-4">
                  <legend className="px-1 text-sm font-semibold text-ink">Combo {b.slot}{b.name ? `: ${b.name}` : ""}</legend>
                  <Field label="Name"><input className={inputClass} maxLength={60} placeholder="Cut + Beard" value={b.name} onChange={(e) => updateBundle(b.slot, { name: e.target.value })} /></Field>
                  <Field label="Description (optional)"><input className={inputClass} maxLength={160} placeholder="Our most popular pair. Mention any saving here." value={b.description} onChange={(e) => updateBundle(b.slot, { description: e.target.value })} /></Field>
                  <div role="group" aria-label={`Services in ${b.name || `combo ${b.slot}`}`} className="grid gap-1.5 sm:grid-cols-2">
                    {facts.services.map((s) => {
                      const on = b.serviceIds.includes(s.id)
                      return (
                        <label key={s.id} className="flex items-center gap-2 text-sm text-ink">
                          <input
                            type="checkbox"
                            className="h-5 w-5"
                            checked={on}
                            disabled={!on && n >= BUNDLE_MAX_SERVICES}
                            onChange={(e) => updateBundle(b.slot, { serviceIds: e.target.checked ? [...b.serviceIds, s.id] : b.serviceIds.filter((id) => id !== s.id) })}
                          />
                          {s.name} <span className="text-ink-muted">· {fmt(s.price)}</span>
                        </label>
                      )
                    })}
                  </div>
                  {resolved && <p className="text-sm text-ink">Shown as <b>{fmt(resolved.totalPrice)}</b>{resolved.totalMinutes > 0 ? ` · about ${resolved.totalMinutes} min` : ""}</p>}
                  {n < BUNDLE_MIN_SERVICES && warn(`Pick at least ${BUNDLE_MIN_SERVICES} services, or this combo stays hidden.`)}
                  {gone && warn("A service in this combo was removed or switched off, so the combo is hidden on your page until you fix it.")}
                  {n >= BUNDLE_MIN_SERVICES && !gone && n > facts.maxServicesBooking && warn(`Your Booking rules allow ${facts.maxServicesBooking} service${facts.maxServicesBooking === 1 ? "" : "s"} per booking, so the Book button stays hidden for this combo. Raise “Services per booking” in Booking rules to allow it.`)}
                  {n >= BUNDLE_MIN_SERVICES && !gone && n > facts.maxServicesQueue && warn(`Your Queue rules allow ${facts.maxServicesQueue} service${facts.maxServicesQueue === 1 ? "" : "s"} per visit, so the Queue button stays hidden for this combo.`)}
                  <div>
                    <button type="button" className={secondaryButtonClass} onClick={() => { if (window.confirm(`Remove “${b.name || `Combo ${b.slot}`}”?`)) saveBundles(bundles.filter((x) => x.slot !== b.slot)) }}>Remove combo</button>
                  </div>
                </fieldset>
              )
            })}
            <div>
              <button type="button" className={secondaryButtonClass} disabled={!freeSlot} onClick={() => freeSlot && saveBundles([...bundles, { slot: freeSlot, name: "", description: "", serviceIds: [] }])}>
                {freeSlot ? "Add a combo" : `You’ve added the most (${MAX_BUNDLES})`}
              </button>
            </div>
            <p className="text-xs text-ink-muted">The price shown is your services’ prices added up, because that is what customers are charged when they book. To offer a saving, say so in the description.</p>
          </>
        )}
      </Block>

      <Block title="Before and after pictures" hint={`Show your work. Up to ${MAX_BEFORE_AFTER} pairs. A pair needs both pictures to show.`} on={c.show.beforeAfter} onChange={(v) => flip("beforeAfter", v)}>
        <Rows
          items={c.beforeAfter}
          max={MAX_BEFORE_AFTER}
          blank={{ before: "", after: "", caption: "" }}
          addLabel="Add a pair"
          onChange={(v) => set("beforeAfter", v)}
          render={(pair, upd) => (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["before", "after"] as const).map((side) => (
                  <div key={side} className="grid gap-2">
                    <span className="text-xs font-medium capitalize text-ink">{side}</span>
                    {pair[side] ? (
                      <div className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={pair[side]} alt={`${side} picture`} className="h-16 w-14 rounded-lg object-cover" />
                        <button type="button" className={secondaryButtonClass} onClick={() => upd({ ...pair, [side]: "" })}>Remove</button>
                      </div>
                    ) : (
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={busy}
                        aria-label={`${side} picture`}
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ""
                          if (!file) return
                          const url = await uploadPhoto(file)
                          if (url) upd({ ...pair, [side]: url })
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <input aria-label="Caption" className={inputClass} maxLength={80} placeholder="Caption, e.g. Balayage and trim (optional)" value={pair.caption} onChange={(e) => upd({ ...pair, caption: e.target.value })} />
              {Boolean(pair.before) !== Boolean(pair.after) && warn("Add both pictures, or this pair stays hidden.")}
            </>
          )}
        />
        <p className="text-xs text-ink-muted">Only post pictures of customers who have said you may.</p>
      </Block>

      <Block
        title="Booking policy (from your payment rules)"
        hint="Tells customers about your deposit, payment deadline and refunds in plain words. It is written from your real settings, so it can’t disagree with what the system does."
        on={c.show.bookingPolicy}
        onChange={(v) => flip("bookingPolicy", v)}
      >
        {!facts?.policy ? (
          <p className="text-sm text-ink-muted">We couldn’t read your payment rules just now. Open Settings &gt; Payments &gt; Payment rules, then come back.</p>
        ) : (
          <div className="rounded-lg border border-line bg-white p-3">
            <p className="mb-2 text-xs font-medium text-ink">This is what customers will read</p>
            <ul className="grid gap-1.5 text-sm text-ink">
              {lines.map((l) => <li key={l}>✓ {l}</li>)}
              {facts.policy.refundNote && <li className="mt-1 text-ink-muted">{facts.policy.refundNote}</li>}
            </ul>
          </div>
        )}
        <p className="text-xs text-ink-muted">To change these lines, change your Payment rules (Settings &gt; Payments) or the cancellation window in Booking rules.</p>
        <Field label={`Your own extra line, for example a no-show rule (${c.policyNote.length} of 300)`}>
          <textarea className={inputClass} rows={3} maxLength={300} placeholder="If you don’t arrive within 15 minutes of your time, we may give your slot to someone else." value={c.policyNote} onChange={(e) => set("policyNote", e.target.value)} />
        </Field>
      </Block>
    </SettingsCard>
  )
}
