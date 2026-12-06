// app/admin/settings/ShishaExtrasEditor.tsx
"use client"

import { emptySchedule } from "@/lib/site/schedule"
import type { ShishaEditorFacts } from "@/lib/site/load-site"
import { GROUP_MIN_GUESTS, MAX_PAIRINGS, MAX_SPECIALS, SPECIAL_KINDS, STAMP_GOAL, isSpecialKind, type SiteContent, type SiteSpecial } from "@/lib/site/types"
import { Block, Field, Rows } from "./editor-bits"
import { ScheduleFields } from "./ScheduleFields"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > "Shisha extras" (Shisha Lounge template only): tonight's special / flavour of the week, sold-out tag, pairing
// suggestions, loyalty stamp card, live "is it busy?" badge and the birthday / group booking form. Specials can point at the
// shop's real flavours (`facts`), so the price and "Sold out" on the page are always the live ones. Everything typed is cleaned
// again on the server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

const warn = (text: string) => <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{text}</p>

export function ShishaExtrasCard({ c, set, facts }: { c: SiteContent; set: Setter; facts: ShishaEditorFacts | null }) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const noWa = !c.whatsappNumber
  const waWarn = noWa && warn("Add your WhatsApp number under “Opening hours and address” above, or the WhatsApp button stays hidden.")

  const specials = c.specials
  const saveSpecials = (next: SiteSpecial[]) => set("specials", [...next].sort((a, b) => a.slot - b.slot))
  const update = (slot: number, patch: Partial<SiteSpecial>) => saveSpecials(specials.map((s) => (s.slot === slot ? { ...s, ...patch } : s)))
  const freeSlot = Array.from({ length: MAX_SPECIALS }, (_, i) => i + 1).find((n) => !specials.some((s) => s.slot === n))
  const stamp = c.stampCard
  const group = c.groupBooking
  const sizes = Array.from({ length: GROUP_MIN_GUESTS.max - GROUP_MIN_GUESTS.min + 1 }, (_, i) => GROUP_MIN_GUESTS.min + i)

  return (
    <SettingsCard title="Shisha extras" description="Built from your real flavours and hookahs, so your page matches what you actually have.">
      <Block
        title="Tonight’s special / flavour of the week"
        hint={`Up to ${MAX_SPECIALS} highlighted offers. Link one to a flavour and the page shows its live price and a “Sold out” tag.`}
        on={c.show.specials}
        onChange={(v) => flip("specials", v)}
      >
        {specials.map((s) => {
          const linked = s.productId ? facts?.flavours.find((f) => f.id === s.productId) : undefined
          return (
            <fieldset key={s.slot} className="grid gap-3 rounded-xl border border-line bg-white p-4">
              <legend className="px-1 text-sm font-semibold text-ink">Special {s.slot}{s.title ? `: ${s.title}` : ""}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="What kind">
                  <select className={inputClass} value={s.kind} onChange={(e) => isSpecialKind(e.target.value) && update(s.slot, { kind: e.target.value })}>
                    {SPECIAL_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </select>
                </Field>
                <Field label="About one of your flavours (optional)">
                  <select className={inputClass} value={linked ? s.productId : ""} onChange={(e) => update(s.slot, { productId: e.target.value })}>
                    <option value="">Not linked to a flavour</option>
                    {(facts?.flavours ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}{f.available ? "" : " (sold out)"}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Title"><input className={inputClass} maxLength={60} placeholder={linked ? linked.name : "e.g. Double Apple + Mint"} value={s.title} onChange={(e) => update(s.slot, { title: e.target.value })} /></Field>
              <Field label="Text (optional)"><input className={inputClass} maxLength={160} placeholder="Why it’s special tonight" value={s.text} onChange={(e) => update(s.slot, { text: e.target.value })} /></Field>
              {s.productId && !linked && warn("That flavour no longer exists, so this special is hidden on your page until you pick another.")}
              <ScheduleFields what="special" value={s.schedule} onChange={(schedule) => update(s.slot, { schedule })} />
              <div><button type="button" className={secondaryButtonClass} onClick={() => { if (window.confirm(`Remove special ${s.slot}?`)) saveSpecials(specials.filter((x) => x.slot !== s.slot)) }}>Remove special</button></div>
            </fieldset>
          )
        })}
        <div>
          <button type="button" className={secondaryButtonClass} disabled={!freeSlot} onClick={() => freeSlot && saveSpecials([...specials, { slot: freeSlot, kind: "tonight", title: "", text: "", productId: "", schedule: emptySchedule() }])}>
            {freeSlot ? "Add a special" : `You’ve added the most (${MAX_SPECIALS})`}
          </button>
        </div>
        <p className="text-xs text-ink-muted">Tip: for “tonight only”, choose the day under “Show only on certain dates or days”.</p>
        {waWarn}
      </Block>

      <Block
        title="Show sold-out flavours with a tag"
        hint="Flavours you switch to unavailable stay on your menu marked “Sold out”, instead of disappearing. They can’t be picked for the “build your hookah” list."
        on={c.show.soldOutBadge}
        onChange={(v) => flip("soldOutBadge", v)}
      />

      <Block title="Pairing suggestions" hint={`Up to ${MAX_PAIRINGS} “this goes well with that” ideas, like a flavour and a drink.`} on={c.show.pairings} onChange={(v) => flip("pairings", v)}>
        <Rows
          items={c.pairings}
          max={MAX_PAIRINGS}
          blank={{ mix: "", drink: "", note: "" }}
          addLabel="Add a pairing"
          onChange={(v) => set("pairings", v)}
          render={(x, upd) => (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <input aria-label="Flavour or mix" className={inputClass} maxLength={60} placeholder="Flavour or mix, e.g. Double Apple" value={x.mix} onChange={(e) => upd({ ...x, mix: e.target.value })} />
                <input aria-label="Drink" className={inputClass} maxLength={60} placeholder="Drink, e.g. Iced mint tea" value={x.drink} onChange={(e) => upd({ ...x, drink: e.target.value })} />
              </div>
              <input aria-label="Why it works" className={inputClass} maxLength={100} placeholder="Why it works (optional)" value={x.note} onChange={(e) => upd({ ...x, note: e.target.value })} />
            </>
          )}
        />
      </Block>

      <Block title="Loyalty stamp card" hint="A picture of your stamp-card offer, with a button to ask for a card on WhatsApp." on={c.show.stampCard} onChange={(v) => flip("stampCard", v)}>
        {warn("Your team gives out the stamps. The system doesn’t count them, so this describes your offer and nothing more. Only switch it on if you really run a card.")}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Stamps to collect">
            <select className={inputClass} value={stamp.goal} onChange={(e) => set("stampCard", { ...stamp, goal: Number(e.target.value) })}>
              {Array.from({ length: STAMP_GOAL.max - STAMP_GOAL.min + 1 }, (_, i) => STAMP_GOAL.min + i).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Field label="What they get"><input className={inputClass} maxLength={40} placeholder="a free hookah" value={stamp.reward} onChange={(e) => set("stampCard", { ...stamp, reward: e.target.value })} /></Field>
        </div>
        <Field label="Extra words (optional)"><textarea className={inputClass} rows={2} maxLength={160} placeholder="One stamp per hookah. Ask your host to stamp your card." value={stamp.text} onChange={(e) => set("stampCard", { ...stamp, text: e.target.value })} /></Field>
        <Field label="Button wording (optional)"><input className={inputClass} maxLength={28} placeholder="Ask for your card" value={stamp.buttonLabel} onChange={(e) => set("stampCard", { ...stamp, buttonLabel: e.target.value })} /></Field>
        {waWarn}
      </Block>

      <Block
        title="Live “is it busy?” badge"
        hint="Shows Quiet, Getting busy or Busy at the top of your page, from how many of your hookahs are free right now. It doesn’t promise a seat, so keep your reservation option on."
        on={c.show.busyStatus}
        onChange={(v) => flip("busyStatus", v)}
      >
        {facts && facts.hookahs === 0 && warn("You have no active hookahs set up in the Shisha module yet, so the badge stays hidden.")}
        <p className="text-xs text-ink-muted">A hookah counts as free when it isn’t in maintenance and has no live session, the same rule your counter uses. Only the level is shown, never numbers.</p>
      </Block>

      <Block title="Birthday and group booking form" hint="A form for bigger parties. It opens WhatsApp with the occasion, number of guests and time filled in. Your team confirms there." on={c.show.groupBooking} onChange={(v) => flip("groupBooking", v)}>
        <Field label="Title (optional)"><input className={inputClass} maxLength={60} placeholder="Birthdays & groups" value={group.title} onChange={(e) => set("groupBooking", { ...group, title: e.target.value })} /></Field>
        <Field label="Intro (optional)"><input className={inputClass} maxLength={200} placeholder="Bringing the crew? Tell us about it and we’ll set it up." value={group.intro} onChange={(e) => set("groupBooking", { ...group, intro: e.target.value })} /></Field>
        <Field label="Smallest group this form is for">
          <select className={inputClass} value={group.minGuests} onChange={(e) => set("groupBooking", { ...group, minGuests: Number(e.target.value) })}>
            {sizes.map((n) => <option key={n} value={n}>{n} people</option>)}
          </select>
        </Field>
        {waWarn}
      </Block>
    </SettingsCard>
  )
}
