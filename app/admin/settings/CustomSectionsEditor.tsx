// app/admin/settings/CustomSectionsEditor.tsx
"use client"

import { CUSTOM_SLOTS, TITLE_MAX } from "@/lib/site/layout"
import { CUSTOM_TEXT_MAX, IMAGE_POSITIONS, MAX_CUSTOM, isImagePosition, type SiteContent, type SiteCustomSection } from "@/lib/site/types"
import { emptySchedule } from "@/lib/site/schedule"
import { Field } from "./editor-bits"
import { ScheduleFields } from "./ScheduleFields"
import { SettingsCard, inputClass, secondaryButtonClass } from "./ui"

// ---------------------------------------------------------------------------
// Landing Page > Custom sections: up to 3 sections the owner writes themselves (parking, corporate bookings, gift
// vouchers...). Each has a title, text, an optional picture and an optional button. Where it sits on the page, and
// whether it shows, is decided like every other section (Page layout card). Everything typed is cleaned again on the
// server (sanitizeContent), so this file only has to be convenient.
// ---------------------------------------------------------------------------

type Setter = <K extends keyof SiteContent>(k: K, v: SiteContent[K]) => void

export function CustomSectionsCard({ c, set, uploadPhoto, busy }: { c: SiteContent; set: Setter; uploadPhoto: (file: File) => Promise<string | null>; busy: boolean }) {
  const list = c.customSections
  const freeSlot = CUSTOM_SLOTS.find((n) => !list.some((s) => s.slot === n))

  const save = (next: SiteCustomSection[]) => set("customSections", [...next].sort((a, b) => a.slot - b.slot))
  const update = (slot: number, patch: Partial<SiteCustomSection>) => save(list.map((s) => (s.slot === slot ? { ...s, ...patch } : s)))
  const add = () => {
    if (!freeSlot) return
    save([...list, { slot: freeSlot, title: "", text: "", imageUrl: "", imageAlt: "", imagePosition: "right", buttonLabel: "", buttonUrl: "", visible: true, schedule: emptySchedule() }])
  }
  const remove = (s: SiteCustomSection) => {
    if (!window.confirm(`Remove “${s.title || `Custom section ${s.slot}`}”? Its text and picture are deleted from your draft.`)) return
    save(list.filter((x) => x.slot !== s.slot))
  }

  return (
    <SettingsCard title="Custom sections" description={`Add up to ${MAX_CUSTOM} sections of your own, for example Parking, Corporate bookings or Gift vouchers. After adding one, use “Page layout” to place it.`}>
      {list.length === 0 && <p className="text-sm text-ink-muted">You haven’t added any yet.</p>}

      {list.map((s) => {
        const linkProblem = s.buttonUrl.trim() !== "" && !s.buttonUrl.trim().toLowerCase().startsWith("https://")
        const halfButton = (s.buttonLabel.trim() !== "") !== (s.buttonUrl.trim() !== "")
        return (
          <fieldset key={s.slot} className="grid gap-3 rounded-xl border border-line bg-white p-4">
            <legend className="px-1 text-sm font-semibold text-ink">Custom section {s.slot}{s.title ? `: ${s.title}` : ""}</legend>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-5 w-5" checked={s.visible} onChange={(e) => update(s.slot, { visible: e.target.checked })} />
                Show on my page
              </label>
              <button type="button" className={secondaryButtonClass} onClick={() => remove(s)}>Remove</button>
            </div>

            <Field label="Title">
              <input className={inputClass} maxLength={TITLE_MAX} placeholder="e.g. Parking" value={s.title} onChange={(e) => update(s.slot, { title: e.target.value })} />
            </Field>

            <Field label={`Text (${s.text.length} of ${CUSTOM_TEXT_MAX})`}>
              <textarea className={inputClass} rows={5} maxLength={CUSTOM_TEXT_MAX} placeholder="Write what you want people to know. Leave a blank line to start a new paragraph." value={s.text} onChange={(e) => update(s.slot, { text: e.target.value })} />
            </Field>

            <Field label="Picture (optional)">
              <div className="flex flex-wrap items-center gap-3">
                {s.imageUrl ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.imageUrl} alt={s.imageAlt || "Section picture"} className="h-16 w-24 rounded-lg object-cover" />
                    <button type="button" className={secondaryButtonClass} onClick={() => update(s.slot, { imageUrl: "", imageAlt: "" })}>Remove picture</button>
                  </>
                ) : (
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busy}
                    aria-label={`Picture for custom section ${s.slot}`}
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ""
                      if (!file) return
                      const url = await uploadPhoto(file)
                      if (url) update(s.slot, { imageUrl: url })
                    }}
                  />
                )}
              </div>
            </Field>

            {s.imageUrl && (
              <>
                <Field label="Describe the picture (for people who can’t see it)">
                  <input className={inputClass} maxLength={120} placeholder="e.g. Our covered parking bays" value={s.imageAlt} onChange={(e) => update(s.slot, { imageAlt: e.target.value })} />
                </Field>
                <Field label="Where the picture goes">
                  <select className={inputClass} value={s.imagePosition} onChange={(e) => isImagePosition(e.target.value) && update(s.slot, { imagePosition: e.target.value })}>
                    {IMAGE_POSITIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </Field>
              </>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Button wording (optional)">
                <input className={inputClass} maxLength={28} placeholder="e.g. Buy a voucher" value={s.buttonLabel} onChange={(e) => update(s.slot, { buttonLabel: e.target.value })} />
              </Field>
              <Field label="Button link (optional)">
                <input className={inputClass} maxLength={500} placeholder="https://…" value={s.buttonUrl} onChange={(e) => update(s.slot, { buttonUrl: e.target.value })} />
              </Field>
            </div>
            <ScheduleFields what="section" value={s.schedule} onChange={(schedule) => update(s.slot, { schedule })} />
            {linkProblem && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The link has to start with https:// or the button stays hidden.</p>}
            {!linkProblem && halfButton && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Fill in both the button wording and its link, or the button stays hidden.</p>}
            {!s.title && !s.text.trim() && !s.imageUrl && <p className="text-xs text-ink-muted">Nothing shows on your page until this section has a title, some text or a picture.</p>}
          </fieldset>
        )
      })}

      <div>
        <button type="button" className={secondaryButtonClass} disabled={!freeSlot} onClick={add}>
          {freeSlot ? "Add a section" : `You’ve added the most (${MAX_CUSTOM})`}
        </button>
      </div>
    </SettingsCard>
  )
}

