// app/admin/settings/SharedSectionsEditor.tsx
"use client"

import {
  MAX_FAQS, MAX_HIGHLIGHTS, MAX_TEAM, MAX_TESTIMONIALS, SOCIAL_KINDS,
  type SiteContent, type SiteTemplate,
} from "@/lib/site/types"
import { supports } from "@/lib/site/sections"
import { Block, Field, Rows } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"
import { ScheduleFields } from "./ScheduleFields"

// ---------------------------------------------------------------------------
// Landing Page > Events & Tables and WhatsApp Orders: the optional sections that every template can reuse
// (offer banner, why-us, team, reviews, FAQ, map, social) plus the live "Open now" badge.
// Same idea as BookingSectionsEditor / ShishaSectionsEditor: each section is a switch, and switching it on opens its
// editor underneath. It edits the same draft as the rest of the page (WebsitePanel autosaves it; Publish puts it live).
// Everything typed is cleaned again on the server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

interface Props {
  c: SiteContent
  set: Setter
  template: Extract<SiteTemplate, "events" | "orders">
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}

const COPY = {
  events: {
    whyHint: `Up to ${MAX_HIGHLIGHTS} short reasons people should come to your nights.`,
    whyExample: "e.g. Resident DJs every Friday",
    teamTitle: "Meet the crew",
    teamHint: `Up to ${MAX_TEAM} people (DJs, hosts, staff), with a photo if you like.`,
    roleExample: "Role, e.g. Resident DJ",
    faqs: ["What time do doors open?", "Is there an age limit?", "Can I get a refund on a ticket?"],
  },
  orders: {
    whyHint: `Up to ${MAX_HIGHLIGHTS} short reasons people should order from you.`,
    whyExample: "e.g. Fresh every morning",
    teamTitle: "Meet the team",
    teamHint: `Up to ${MAX_TEAM} people, with a photo if you like.`,
    roleExample: "Role, e.g. Head baker",
    faqs: ["How long does delivery take?", "Do you deliver to my area?", "What payment methods do you accept?"],
  },
} as const

export function SharedSectionsEditor({ c, set, template, uploadPhoto, busy }: Props) {
  const flip = (key: keyof SiteContent["show"], on: boolean) => set("show", { ...c.show, [key]: on })
  const t = COPY[template]

  return (
    <>
      <SettingsCard title="Live features" description="These update by themselves while visitors look at your page.">
        <Block title="“Open now” badge" hint="Shows Open now / Closed and when you next open, worked out from Settings > Business hours in your own time zone. Stays hidden until you have saved business hours." on={c.show.openNow} onChange={(v) => flip("openNow", v)} />
        {supports(template, "ticketsLeft") && (
          <Block title="“Only N left” on tickets" hint="Adds a small badge to a ticket type when 10 or fewer are left, so people book before it sells out. Only for ticket types that have a capacity." on={c.show.ticketsLeft} onChange={(v) => flip("ticketsLeft", v)} />
        )}
      </SettingsCard>

      <SettingsCard title="More sections" description="Switch on what you want to show. Each one opens a small editor. A section you leave empty stays hidden on your page.">
        <Block title="Special offer banner" hint="A coloured strip at the very top, for a promo or announcement." on={c.show.offer} onChange={(v) => flip("offer", v)}>
          <Field label="Title (optional)"><input className={inputClass} maxLength={60} placeholder="Summer special" value={c.offer.title} onChange={(e) => set("offer", { ...c.offer, title: e.target.value })} /></Field>
          <Field label="Message"><input className={inputClass} maxLength={160} placeholder="20% off your first order, this month only" value={c.offer.text} onChange={(e) => set("offer", { ...c.offer, text: e.target.value })} /></Field>
          <Field label="Promo code (optional)"><input className={inputClass} maxLength={20} placeholder="WELCOME20" value={c.offer.code} onChange={(e) => set("offer", { ...c.offer, code: e.target.value })} /></Field>
          <ScheduleFields what="offer banner" value={c.offer.schedule} onChange={(schedule) => set("offer", { ...c.offer, schedule })} />
        </Block>

        <Block title="Why choose us" hint={t.whyHint} on={c.show.highlights} onChange={(v) => flip("highlights", v)}>
          <Rows
            items={c.highlights}
            max={MAX_HIGHLIGHTS}
            blank={{ title: "", text: "" }}
            addLabel="Add a reason"
            onChange={(v) => set("highlights", v)}
            render={(h, upd) => (
              <>
                <input aria-label="Title" className={inputClass} maxLength={40} placeholder={t.whyExample} value={h.title} onChange={(e) => upd({ ...h, title: e.target.value })} />
                <input aria-label="Short description" className={inputClass} maxLength={120} placeholder="One short line (optional)" value={h.text} onChange={(e) => upd({ ...h, text: e.target.value })} />
              </>
            )}
          />
        </Block>

        <Block title={t.teamTitle} hint={t.teamHint} on={c.show.team} onChange={(v) => flip("team", v)}>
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
                    <input aria-label="Role" className={inputClass} maxLength={40} placeholder={t.roleExample} value={m.role} onChange={(e) => upd({ ...m, role: e.target.value })} />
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
            render={(r, upd) => (
              <>
                <textarea aria-label="What they said" className={inputClass} rows={2} maxLength={240} placeholder="What they said" value={r.quote} onChange={(e) => upd({ ...r, quote: e.target.value })} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <input aria-label="Their name" className={inputClass} maxLength={40} placeholder="Their name, e.g. Thandi M." value={r.name} onChange={(e) => upd({ ...r, name: e.target.value })} />
                  <select aria-label="Stars" className={inputClass} value={r.rating} onChange={(e) => upd({ ...r, rating: Number(e.target.value) })}>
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
            <button type="button" className={secondaryButtonClass} onClick={() => set("faqs", t.faqs.map((q) => ({ q, a: "" })))}>
              Start with 3 common questions
            </button>
          )}
        </Block>

        <Block title="Map" hint="Shows a Google map of your address inside the Find us section." on={c.show.map} onChange={(v) => flip("map", v)}>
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
