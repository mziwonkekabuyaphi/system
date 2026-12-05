// app/admin/settings/ShishaSectionsEditor.tsx
"use client"

import {
  MAX_FAQS, MAX_HIGHLIGHTS, MAX_MIXES, MAX_TEAM, MAX_TESTIMONIALS, SHISHA_THEMES, SOCIAL_KINDS,
  type SiteContent, type SiteTheme,
} from "@/lib/site/types"
import { PALETTES } from "@/components/site/shared-sections"
import { Block, Field, Rows } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"
import { ScheduleFields } from "./ScheduleFields"

// ---------------------------------------------------------------------------
// Landing Page > Shisha Lounge: the page's look, its interactive features and its optional sections.
// Same idea as BookingSectionsEditor: each section is a switch, and switching it on opens its editor.
// It edits the same draft as the rest of the page (WebsitePanel autosaves it; Publish puts it live).
// Everything typed is cleaned again on the server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

interface Props {
  c: SiteContent
  set: Setter
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}

const DAYS: { n: number; label: string }[] = [
  { n: 1, label: "Mon" }, { n: 2, label: "Tue" }, { n: 3, label: "Wed" }, { n: 4, label: "Thu" },
  { n: 5, label: "Fri" }, { n: 6, label: "Sat" }, { n: 0, label: "Sun" },
]
const BADGES = ["", "Bestseller", "New", "Staff pick", "Strong", "Light & sweet"]

export function ShishaSectionsEditor({ c, set, uploadPhoto, busy }: Props) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const noWa = !c.whatsappNumber
  const hh = c.happyHour

  return (
    <>
      <SettingsCard title="Look" description="Pick the feel of your page. Your accent colour still comes from Branding.">
        <div role="radiogroup" aria-label="Page look" className="grid gap-3 sm:grid-cols-3">
          {SHISHA_THEMES.map((t) => (
            <ThemeChoice key={t.id} id={t.id} label={t.label} hint={t.hint} selected={c.theme === t.id} onPick={() => set("theme", t.id)} />
          ))}
        </div>
      </SettingsCard>

      <SettingsCard title="Made for lounges" description="Features that turn visitors into orders and reservations. Most send a ready-made WhatsApp message, so you need a WhatsApp number above.">
        {noWa && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Add your WhatsApp number in the WhatsApp card above. Build-your-hookah and Reserve stay hidden until you do.</p>}
        <Block title="“Open now” badge" hint="Shows Open now / Closed and when you next open on your page, worked out from Settings > Business hours in your own time zone. Stays hidden until you have saved business hours." on={c.show.openNow} onChange={(v) => flip("openNow", v)} />
        <Block title="Build your hookah" hint="Customers tap up to 4 flavours on your menu, then send their pick to you on WhatsApp in one tap." on={c.show.builder} onChange={(v) => flip("builder", v)}>
          <p className="text-xs text-ink-muted">Needs “Menu” switched on in Sections above and a WhatsApp number.</p>
        </Block>
        <Block title="Flavour search and mood filters" hint="A search box plus chips like Fruity, Minty &amp; icy and Sweet &amp; creamy. Moods are worked out from your flavour names, so there is nothing to tag." on={c.show.flavourFilter} onChange={(v) => flip("flavourFilter", v)} />
        <Block title="Reserve a table" hint="A small form (name, guests, date, time, where to sit). It opens WhatsApp with everything filled in. Nothing is stored." on={c.show.reserve} onChange={(v) => flip("reserve", v)}>
          <p className="text-xs text-ink-muted">“Where to sit” lists your active areas from Shisha &gt; Stations. Needs a WhatsApp number.</p>
        </Block>
        <Block title="Happy hour" hint="A highlighted card with your deal and times, plus a live “On now” or “Next: today at 16:00” badge in your own time zone." on={c.show.happyHour} onChange={(v) => flip("happyHour", v)}>
          <Field label="The deal">
            <input className={inputClass} maxLength={160} placeholder="2-for-1 refills and R20 off every hookah" value={hh.text} onChange={(e) => set("happyHour", { ...hh, text: e.target.value })} />
          </Field>
          <div>
            <span className="mb-1 block text-sm font-medium text-ink">Days</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Happy hour days">
              {DAYS.map((d) => {
                const on = hh.days.includes(d.n)
                return (
                  <button
                    key={d.n}
                    type="button"
                    aria-pressed={on}
                    className={`${secondaryButtonClass} ${on ? "ring-2 ring-accent" : ""}`}
                    onClick={() => set("happyHour", { ...hh, days: on ? hh.days.filter((x) => x !== d.n) : [...hh.days, d.n].sort((a, b) => a - b) })}
                  >
                    {d.label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts"><input type="time" className={inputClass} value={hh.start} onChange={(e) => set("happyHour", { ...hh, start: e.target.value || hh.start })} /></Field>
            <Field label="Ends"><input type="time" className={inputClass} value={hh.end} onChange={(e) => set("happyHour", { ...hh, end: e.target.value || hh.end })} /></Field>
          </div>
          {!hh.text && <p className="text-xs text-amber-800">Write the deal, or the Happy hour card stays hidden.</p>}
        </Block>
      </SettingsCard>

      <SettingsCard title="More sections" description="Switch on what you want to show. Each one opens a small editor. A section you leave empty stays hidden on your page.">
        <Block title="Special offer banner" hint="A coloured strip at the very top, for a promo or announcement." on={c.show.offer} onChange={(v) => flip("offer", v)}>
          <Field label="Title (optional)"><input className={inputClass} maxLength={60} placeholder="Friday special" value={c.offer.title} onChange={(e) => set("offer", { ...c.offer, title: e.target.value })} /></Field>
          <Field label="Message"><input className={inputClass} maxLength={160} placeholder="Free refill with every second hookah" value={c.offer.text} onChange={(e) => set("offer", { ...c.offer, text: e.target.value })} /></Field>
          <Field label="Promo code (optional)"><input className={inputClass} maxLength={20} placeholder="SMOKE20" value={c.offer.code} onChange={(e) => set("offer", { ...c.offer, code: e.target.value })} /></Field>
          <ScheduleFields what="offer banner" value={c.offer.schedule} onChange={(schedule) => set("offer", { ...c.offer, schedule })} />
        </Block>

        <Block title="Signature mixes" hint={`Up to ${MAX_MIXES} blends your lounge is known for. Each gets an “Order this mix” WhatsApp button.`} on={c.show.mixes} onChange={(v) => flip("mixes", v)}>
          <Rows
            items={c.mixes}
            max={MAX_MIXES}
            blank={{ name: "", blend: "", price: "", badge: "" }}
            addLabel="Add a mix"
            onChange={(v) => set("mixes", v)}
            render={(m, upd) => (
              <>
                <input aria-label="Mix name" className={inputClass} maxLength={40} placeholder="Mix name, e.g. Blue Lagoon" value={m.name} onChange={(e) => upd({ ...m, name: e.target.value })} />
                <input aria-label="What is in it" className={inputClass} maxLength={100} placeholder="What's in it, e.g. Blueberry, mint and a hint of lemon" value={m.blend} onChange={(e) => upd({ ...m, blend: e.target.value })} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input aria-label="Price" className={inputClass} maxLength={20} placeholder="Price, e.g. R180" value={m.price} onChange={(e) => upd({ ...m, price: e.target.value })} />
                  <select aria-label="Badge" className={inputClass} value={m.badge} onChange={(e) => upd({ ...m, badge: e.target.value })}>
                    {BADGES.map((b) => <option key={b} value={b}>{b || "No badge"}</option>)}
                  </select>
                </div>
              </>
            )}
          />
        </Block>

        <Block title="First-timer guide" hint="Four friendly steps for people who have never been: pick a spot, choose a flavour, we set it up, relax." on={c.show.firstTimer} onChange={(v) => flip("firstTimer", v)} />

        <Block title="18+ notice" hint="A slim strip at the top: “18+ only. Please bring valid ID.”" on={c.show.ageNotice} onChange={(v) => flip("ageNotice", v)} />

        <Block title="Why people love us" hint={`Up to ${MAX_HIGHLIGHTS} short reasons people should pick you.`} on={c.show.highlights} onChange={(v) => flip("highlights", v)}>
          <Rows
            items={c.highlights}
            max={MAX_HIGHLIGHTS}
            blank={{ title: "", text: "" }}
            addLabel="Add a reason"
            onChange={(v) => set("highlights", v)}
            render={(h, upd) => (
              <>
                <input aria-label="Title" className={inputClass} maxLength={40} placeholder="e.g. Fresh coals, always" value={h.title} onChange={(e) => upd({ ...h, title: e.target.value })} />
                <input aria-label="Short description" className={inputClass} maxLength={120} placeholder="One short line (optional)" value={h.text} onChange={(e) => upd({ ...h, text: e.target.value })} />
              </>
            )}
          />
        </Block>

        <Block title="Meet the hookah crew" hint={`Up to ${MAX_TEAM} people, with a photo if you like.`} on={c.show.team} onChange={(v) => flip("team", v)}>
          <Rows
            items={c.team}
            max={MAX_TEAM}
            blank={{ name: "", role: "", photoUrl: "", staffId: "" }}
            addLabel="Add a person"
            onChange={(v) => set("team", v)}
            render={(m, upd) => (
              <>
                <div className="flex items-center gap-3">
                  {m.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.photoUrl} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-line text-xs text-ink-muted" aria-hidden>Photo</span>
                  )}
                  <div className="grid flex-1 gap-2 sm:grid-cols-2">
                    <input aria-label="Name" className={inputClass} maxLength={40} placeholder="Name" value={m.name} onChange={(e) => upd({ ...m, name: e.target.value })} />
                    <input aria-label="Role" className={inputClass} maxLength={40} placeholder="Role, e.g. Head hookah master" value={m.role} onChange={(e) => upd({ ...m, role: e.target.value })} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {m.photoUrl ? (
                    <button type="button" className={secondaryButtonClass} onClick={() => upd({ ...m, photoUrl: "" })}>Remove photo</button>
                  ) : (
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={busy}
                      aria-label={`Photo for ${m.name || "this person"}`}
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ""
                        if (!file) return
                        const url = await uploadPhoto(file)
                        if (url) upd({ ...m, photoUrl: url })
                      }}
                    />
                  )}
                </div>
              </>
            )}
          />
        </Block>

        <Block title="Customer reviews" hint="Quotes from real customers. Only add ones people have actually given you." on={c.show.testimonials} onChange={(v) => flip("testimonials", v)}>
          <Rows
            items={c.testimonials}
            max={MAX_TESTIMONIALS}
            blank={{ name: "", quote: "", rating: 5 }}
            addLabel="Add a review"
            onChange={(v) => set("testimonials", v)}
            render={(t, upd) => (
              <>
                <textarea aria-label="What they said" className={inputClass} rows={2} maxLength={240} placeholder="What they said" value={t.quote} onChange={(e) => upd({ ...t, quote: e.target.value })} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input aria-label="Their name" className={inputClass} maxLength={40} placeholder="Their name, e.g. Thandi M." value={t.name} onChange={(e) => upd({ ...t, name: e.target.value })} />
                  <select aria-label="Stars" className={inputClass} value={t.rating} onChange={(e) => upd({ ...t, rating: Number(e.target.value) })}>
                    {[5, 4, 3].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n} stars)</option>)}
                  </select>
                </div>
              </>
            )}
          />
        </Block>

        <Block title="Questions and answers (FAQ)" hint="Answer what customers always ask. Questions without an answer stay hidden." on={c.show.faqs} onChange={(v) => flip("faqs", v)}>
          <Rows
            items={c.faqs}
            max={MAX_FAQS}
            blank={{ q: "", a: "" }}
            addLabel="Add a question"
            onChange={(v) => set("faqs", v)}
            render={(f, upd) => (
              <>
                <input aria-label="Question" className={inputClass} maxLength={120} placeholder="Question" value={f.q} onChange={(e) => upd({ ...f, q: e.target.value })} />
                <textarea aria-label="Answer" className={inputClass} rows={2} maxLength={400} placeholder="Answer" value={f.a} onChange={(e) => upd({ ...f, a: e.target.value })} />
              </>
            )}
          />
          {c.faqs.length === 0 && (
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => set("faqs", ["Do I need to reserve?", "Do you have non-tobacco options?", "Can I bring my own food?", "Is there an age limit?"].map((q) => ({ q, a: "" })))}
            >
              Start with 4 common questions
            </button>
          )}
        </Block>

        <Block title="Map" hint="Shows a Google map of your address inside the Visit us section." on={c.show.map} onChange={(v) => flip("map", v)}>
          {!c.address && <p className="text-xs text-amber-800">Add your address under “Opening hours and address” above, or the map stays hidden.</p>}
        </Block>

        <Block title="Social links" hint="Round buttons to your profiles, near the bottom of the page." on={c.show.social} onChange={(v) => flip("social", v)}>
          {SOCIAL_KINDS.map((k) => (
            <Field key={k.key} label={k.label}>
              <input className={inputClass} maxLength={200} placeholder={k.placeholder} value={c.social[k.key]} onChange={(e) => set("social", { ...c.social, [k.key]: e.target.value })} />
            </Field>
          ))}
        </Block>
      </SettingsCard>
    </>
  )
}

function ThemeChoice({ id, label, hint, selected, onPick }: { id: SiteTheme; label: string; hint: string; selected: boolean; onPick: () => void }) {
  const p = PALETTES[id]
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={`rounded-xl border p-3 text-left transition ${selected ? "border-transparent ring-2 ring-accent" : "border-line hover:border-ink-muted"}`}
    >
      <span className="mb-3 block rounded-lg p-3" style={{ background: p.bg, border: `1px solid ${p.line}` }} aria-hidden>
        <span className="block h-2 w-2/3 rounded" style={{ background: p.ink }} />
        <span className="mt-2 block h-1.5 w-full rounded" style={{ background: p.muted, opacity: 0.5 }} />
        <span className="mt-3 flex gap-1.5">
          <span className="h-4 w-10 rounded" style={{ background: p.card, border: `1px solid ${p.line}` }} />
          <span className="h-4 w-10 rounded" style={{ background: p.card, border: `1px solid ${p.line}` }} />
        </span>
      </span>
      <span className="block text-sm font-medium text-ink">{label}</span>
      <span className="block text-xs text-ink-muted">{hint}</span>
    </button>
  )
}
