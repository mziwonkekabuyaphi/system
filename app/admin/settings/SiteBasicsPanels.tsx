// app/admin/settings/SiteBasicsPanels.tsx
"use client"

import { useState } from "react"

import { BLOCKS, TITLE_MAX, isCustomBlock, isDefaultLayout, resolveOrder } from "@/lib/site/layout"
import { ANNOUNCEMENT_TONES, SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, type SiteContent, type SiteTemplate } from "@/lib/site/types"
import { resolveSeo } from "@/lib/site/seo"
import { Block, Field } from "./editor-bits"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page cards that every template shares: the page layout (order and section titles), the announcement bar and
// "Search and sharing" (SEO).
// They edit the same draft as the rest of the page (WebsitePanel autosaves it; Publish puts it live).
// Everything typed is cleaned again on the server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

export function AnnouncementCard({ c, set }: { c: SiteContent; set: Setter }) {
  const a = c.announcement
  const upd = (patch: Partial<SiteContent["announcement"]>) => set("announcement", { ...a, ...patch })
  const backwards = Boolean(a.startsOn && a.endsOn && a.endsOn < a.startsOn)

  return (
    <SettingsCard title="Announcement bar" description="A notice across the top of your page, for things like a closure, load-shedding or a public holiday. Unlike the offer banner it can switch itself on and off on dates you choose.">
      <Block
        title="Show an announcement"
        hint="Appears above everything else. Leave the dates empty to show it until you switch it off."
        on={c.show.announcement}
        onChange={(v) => set("show", { ...c.show, announcement: v })}
      >
        <Field label="Message">
          <input className={inputClass} maxLength={160} placeholder="Closed Monday for Heritage Day. Back Tuesday at 10:00." value={a.text} onChange={(e) => upd({ text: e.target.value })} />
        </Field>
        <div role="radiogroup" aria-label="Style" className="grid gap-2 sm:grid-cols-3">
          {ANNOUNCEMENT_TONES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={a.tone === t.id}
              onClick={() => upd({ tone: t.id })}
              className={`rounded-lg border p-2 text-left text-sm ${a.tone === t.id ? "border-transparent ring-2 ring-accent" : "border-line hover:border-ink-muted"}`}
            >
              <span className="block font-medium text-ink">{t.label}</span>
              <span className="block text-xs text-ink-muted">{t.hint}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Show from (optional)"><input type="date" className={inputClass} value={a.startsOn} onChange={(e) => upd({ startsOn: e.target.value })} /></Field>
          <Field label="Show until, including this day (optional)"><input type="date" className={inputClass} value={a.endsOn} onChange={(e) => upd({ endsOn: e.target.value })} /></Field>
        </div>
        <p className="text-xs text-ink-muted">Dates follow your business time zone (Settings &gt; Business). After the last day it hides itself, no need to Publish again.</p>
        {backwards && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The end date is before the start date, so this announcement will never show.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Link wording (optional)"><input className={inputClass} maxLength={28} placeholder="Read more" value={a.linkLabel} onChange={(e) => upd({ linkLabel: e.target.value })} /></Field>
          <Field label="Link address (optional)"><input className={inputClass} maxLength={500} placeholder="https://…" value={a.linkUrl} onChange={(e) => upd({ linkUrl: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-5 w-5" checked={a.dismissible} onChange={(e) => upd({ dismissible: e.target.checked })} />
          Let visitors close it
        </label>
        <p className="text-xs text-ink-muted">Preview shows it even when the dates say visitors wouldn’t see it yet, with a small “Preview only” note.</p>
      </Block>
    </SettingsCard>
  )
}

export function SeoCard({ c, set, shopName, host, uploadPhoto, busy }: {
  c: SiteContent
  set: Setter
  shopName: string
  /** The address people will see in Google, e.g. glow-salon.zozoweb.co.za. Empty = not known yet. */
  host: string
  uploadPhoto: (file: File) => Promise<string | null>
  busy: boolean
}) {
  const s = c.seo
  const upd = (patch: Partial<SiteContent["seo"]>) => set("seo", { ...s, ...patch })
  const shown = resolveSeo(c, shopName)

  return (
    <SettingsCard title="Search and sharing" description="How your page looks in Google and when someone shares the link on WhatsApp, Facebook or X. Leave a box empty and we use your headline and the line under it.">
      <div className="rounded-xl border border-line bg-card p-4" aria-label="Preview of your page in Google">
        <p className="truncate text-xs text-ink-muted">{host || "your-address.co.za"}</p>
        <p className="mt-0.5 truncate text-lg text-blue-700 [[data-admin-theme=dark]_&]:text-blue-300">{shown.title}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{shown.description}</p>
      </div>
      <Field label={`Page title (${s.title.length} of ${SEO_TITLE_MAX})`}>
        <input className={inputClass} maxLength={SEO_TITLE_MAX} placeholder={shown.title} value={s.title} onChange={(e) => upd({ title: e.target.value })} />
      </Field>
      <Field label={`Description (${s.description.length} of ${SEO_DESCRIPTION_MAX})`}>
        <textarea className={inputClass} rows={2} maxLength={SEO_DESCRIPTION_MAX} placeholder={shown.description} value={s.description} onChange={(e) => upd({ description: e.target.value })} />
      </Field>
      <Field label="Share picture (optional)">
        <div className="flex flex-wrap items-center gap-3">
          {s.imageUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.imageUrl} alt="Share picture" className="h-16 w-28 rounded-lg object-cover" />
              <button type="button" className={secondaryButtonClass} onClick={() => upd({ imageUrl: "" })}>Remove</button>
            </>
          ) : (
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              aria-label="Share picture"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ""
                if (!file) return
                const url = await uploadPhoto(file)
                if (url) upd({ imageUrl: url })
              }}
            />
          )}
        </div>
        <p className="mt-1 text-xs text-ink-muted">Wide photos work best (about 1200 × 630). Empty = your main photo, then your logo.</p>
      </Field>
      <label className="flex items-start gap-2 text-sm text-ink">
        <input type="checkbox" className="mt-0.5 h-5 w-5" checked={s.hideFromSearch} onChange={(e) => upd({ hideFromSearch: e.target.checked })} />
        <span>
          Ask Google not to list this page
          <span className="block text-xs text-ink-muted">Customers with your link can still open it. Google can take a while to drop a page it already knows.</span>
        </span>
      </label>
    </SettingsCard>
  )
}

/**
 * Page layout: move the sections of the page up and down and give each one your own title.
 * Buttons rather than drag-and-drop on purpose: they work with a thumb on a phone and with a keyboard or screen reader.
 * A section that is switched off (or has nothing to show) is skipped on the page wherever it sits, so the list always
 * shows every section the template has and marks the ones that are off.
 */
export function LayoutCard({ c, set, template }: { c: SiteContent; set: Setter; template: SiteTemplate }) {
  const defs = BLOCKS[template]
  const fullOrder = resolveOrder(template, c.layout.order)
  // A custom section the owner hasn't added doesn't get a row, but keeps its place in the saved order.
  const customOf = (id: string) => c.customSections.find((s) => `custom${s.slot}` === id)
  const order = fullOrder.filter((id) => !isCustomBlock(id) || customOf(id))
  const [said, setSaid] = useState("")
  const isOn = (keys: readonly (keyof SiteContent["show"])[] | null) => keys === null || keys.some((k) => c.show[k])
  const customised = !isDefaultLayout(template, c.layout)

  const nameOf = (id: (typeof order)[number]) => {
    const custom = customOf(id)
    return custom ? `Custom: ${custom.title || "untitled"}` : (defs.find((d) => d.id === id)?.label ?? "Section")
  }
  function move(i: number, by: -1 | 1) {
    const j = i + by
    if (j < 0 || j >= order.length) return
    // Swap the two visible neighbours inside the full saved order (unused custom slots stay where they are).
    const next = [...fullOrder]
    const a = next.indexOf(order[i])
    const b = next.indexOf(order[j])
    ;[next[a], next[b]] = [next[b], next[a]]
    set("layout", { ...c.layout, order: next })
    setSaid(`${nameOf(order[i])} moved to position ${j + 1} of ${order.length}.`)
  }
  function rename(id: (typeof order)[number], value: string) {
    const titles = { ...c.layout.titles }
    if (value.trim()) titles[id] = value
    else delete titles[id]
    set("layout", { ...c.layout, titles })
  }

  return (
    <SettingsCard title="Page layout" description="Choose the order of the sections on your page and give each one your own title. The top of the page and the footer stay where they are. Sections that are switched off don’t show, wherever they sit.">
      <ol className="grid gap-2">
        {order.map((id, i) => {
          const def = defs.find((d) => d.id === id)!
          const custom = customOf(id)
          const name = nameOf(id)
          const on = custom ? custom.visible : isOn(def.showKeys)
          return (
            <li key={id} className={`grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[auto_1fr] sm:items-center ${on ? "bg-card" : "bg-card opacity-75"}`}>
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-line text-xs font-semibold text-ink" aria-hidden>{i + 1}</span>
                <div className="flex gap-1">
                  <button type="button" className={secondaryButtonClass} disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className={secondaryButtonClass} disabled={i === order.length - 1} aria-label={`Move ${name} down`} onClick={() => move(i, 1)}>↓</button>
                </div>
                <span className="text-sm font-medium text-ink sm:hidden">{name}</span>
              </div>
              <div className="grid gap-1">
                <div className="hidden items-center gap-2 text-sm font-medium text-ink sm:flex">
                  {name}
                  {!on && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Switched off</span>}
                </div>
                {!on && <span className="text-xs font-semibold text-amber-900 sm:hidden">Switched off</span>}
                {custom ? (
                  <p className="text-xs text-ink-muted">Write its title in “Custom sections” above.</p>
                ) : def.title === "" ? (
                  <p className="text-xs text-ink-muted">{def.note ?? "This section has no heading."}</p>
                ) : (
                  <input
                    aria-label={`Title for ${def.label}`}
                    className={inputClass}
                    maxLength={TITLE_MAX}
                    placeholder={def.title}
                    value={c.layout.titles[id] ?? ""}
                    onChange={(e) => rename(id, e.target.value)}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <p role="status" aria-live="polite" className="text-xs text-ink-muted">{said || "Leave a title empty to keep the standard one."}</p>
      {customised && (
        <div>
          <button type="button" className={secondaryButtonClass} onClick={() => { set("layout", { order: [], titles: {} }); setSaid("Order and titles reset to the standard layout.") }}>
            Reset order and titles
          </button>
        </div>
      )}
    </SettingsCard>
  )
}
