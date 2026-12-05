// app/admin/settings/BookingSectionsEditor.tsx
"use client"

import type { ReactNode } from "react"

import {
  MAX_FAQS, MAX_HIGHLIGHTS, MAX_TEAM, MAX_TESTIMONIALS, SOCIAL_KINDS, THEMES,
  type SiteContent, type SiteTheme,
} from "@/lib/site/types"
import { PALETTES } from "@/components/site/shared-sections"
import { SettingsCard, Toggle, inputClass, secondaryButtonClass } from "./ui"
import { ScheduleFields } from "./ScheduleFields"

// ---------------------------------------------------------------------------
// Landing Page > Booking & Queue: the page's look and its optional sections. Each section is a switch;
// switching it on opens its editor right underneath. It edits the same draft as the rest of the page.
// WebsitePanel autosaves that draft a moment after every change; Publish (WebsitePanel) puts it live. Everything typed is
// cleaned again on the server (sanitizeContent), so this file only has to be convenient, not safe.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

interface Props {
  c: SiteContent
  set: Setter
  /** Uploads one photo and returns its URL, or null (the panel shows the error). */
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}

export function BookingSectionsEditor({ c, set, uploadPhoto, busy }: Props) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })

  return (
    <>
      <SettingsCard title="Look" description="Pick the feel of your page. Your accent colour still comes from Branding.">
        <div role="radiogroup" aria-label="Page look" className="grid gap-3 sm:grid-cols-3">
          {THEMES.map((t) => (
            <ThemeChoice key={t.id} id={t.id} label={t.label} hint={t.hint} selected={c.theme === t.id} onPick={() => set("theme", t.id)} />
          ))}
        </div>
      </SettingsCard>

      <SettingsCard title="Live features" description="These update by themselves while visitors look at your page.">
        <Block title="“Open now” badge" hint="Shows Open now / Closed and when you next open, worked out from Settings > Business hours in your own time zone." on={c.show.openNow} onChange={(v) => flip("openNow", v)} />
        <Block title="Live queue status" hint="Shows how many people are waiting and about how long a new customer would wait. Needs the Queue module. Hidden while you are closed." on={c.show.queueStatus} onChange={(v) => flip("queueStatus", v)} />
        <Block title="Book / Join queue on each service" hint="Adds a button to every service in your list. It opens your booking page with that service already chosen, so customers skip a step." on={c.show.serviceButtons} onChange={(v) => flip("serviceButtons", v)}>
          <p className="text-xs text-ink-muted">Needs “Services and prices” switched on above. Customers can still go back and change the service.</p>
        </Block>
      </SettingsCard>

      <SettingsCard title="More sections" description="Switch on what you want to show. Each one opens a small editor. A section you leave empty stays hidden on your page.">
        <Block title="Special offer banner" hint="A coloured strip at the very top, for a promo or announcement." on={c.show.offer} onChange={(v) => flip("offer", v)}>
          <Field label="Title (optional)"><input className={inputClass} maxLength={60} placeholder="Summer special" value={c.offer.title} onChange={(e) => set("offer", { ...c.offer, title: e.target.value })} /></Field>
          <Field label="Message"><input className={inputClass} maxLength={160} placeholder="20% off your first visit, this month only" value={c.offer.text} onChange={(e) => set("offer", { ...c.offer, text: e.target.value })} /></Field>
          <Field label="Promo code (optional)"><input className={inputClass} maxLength={20} placeholder="WELCOME20" value={c.offer.code} onChange={(e) => set("offer", { ...c.offer, code: e.target.value })} /></Field>
          <ScheduleFields what="offer banner" value={c.offer.schedule} onChange={(schedule) => set("offer", { ...c.offer, schedule })} />
        </Block>

        <Block title="Why choose us" hint={`Up to ${MAX_HIGHLIGHTS} short reasons people should pick you.`} on={c.show.highlights} onChange={(v) => flip("highlights", v)}>
          <Rows
            items={c.highlights}
            max={MAX_HIGHLIGHTS}
            blank={{ title: "", text: "" }}
            addLabel="Add a reason"
            onChange={(v) => set("highlights", v)}
            render={(h, upd) => (
              <>
                <input aria-label="Title" className={inputClass} maxLength={40} placeholder="e.g. Qualified stylists" value={h.title} onChange={(e) => upd({ ...h, title: e.target.value })} />
                <input aria-label="Short description" className={inputClass} maxLength={120} placeholder="One short line (optional)" value={h.text} onChange={(e) => upd({ ...h, text: e.target.value })} />
              </>
            )}
          />
        </Block>

        <Block title="How it works" hint="Three simple steps. Written for you from whether you offer Booking, Queue or both." on={c.show.howItWorks} onChange={(v) => flip("howItWorks", v)} />

        <Block title="Meet the team" hint={`Up to ${MAX_TEAM} people, with a photo if you like.`} on={c.show.team} onChange={(v) => flip("team", v)}>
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
                    <input aria-label="Role" className={inputClass} maxLength={40} placeholder="Role, e.g. Senior barber" value={m.role} onChange={(e) => upd({ ...m, role: e.target.value })} />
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
              onClick={() => set("faqs", ["Do I need to book?", "Can I cancel or reschedule?", "What payment methods do you accept?"].map((q) => ({ q, a: "" })))}
            >
              Start with 3 common questions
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

function Block({ title, hint, on, onChange, children }: { title: string; hint: string; on: boolean; onChange: (v: boolean) => void; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-canvas p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">{title}</p>
          <p className="text-xs text-ink-muted">{hint}</p>
        </div>
        <Toggle checked={on} onChange={onChange} label={title} />
      </div>
      {on && children && <div className="mt-3 space-y-3 border-t border-line pt-3">{children}</div>}
    </div>
  )
}

function Rows<T>({ items, max, blank, addLabel, onChange, render }: {
  items: T[]
  max: number
  blank: T
  addLabel: string
  onChange: (next: T[]) => void
  render: (item: T, update: (next: T) => void) => ReactNode
}) {
  return (
    <div className="space-y-3">
      {items.map((item, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-line bg-white/50 p-3">
          {render(item, (next) => onChange(items.map((x, j) => (j === i ? next : x))))}
          <div className="flex gap-2">
            <button type="button" className={secondaryButtonClass} disabled={i === 0} aria-label="Move up" onClick={() => onChange(move(items, i, i - 1))}>↑</button>
            <button type="button" className={secondaryButtonClass} disabled={i === items.length - 1} aria-label="Move down" onClick={() => onChange(move(items, i, i + 1))}>↓</button>
            <button type="button" className={secondaryButtonClass} onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
      {items.length < max && <button type="button" className={secondaryButtonClass} onClick={() => onChange([...items, { ...blank }])}>{addLabel}</button>}
      <p className="text-xs text-ink-muted">{items.length} of {max}</p>
    </div>
  )
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
    </label>
  )
}
