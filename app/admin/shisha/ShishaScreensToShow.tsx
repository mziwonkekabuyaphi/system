// app/admin/shisha/ShishaScreensToShow.tsx
//
// "Screens to show" for the Shisha TV: one on/off switch per screen, the same pattern as
// Settings > Public Display > Screens to show for the booking and queue displays. The
// screens that are on take turns on the TV; a screen with nothing to show is skipped.
//
// Shared by Settings > Shisha settings > TV display and the Shisha page's display drawer,
// so the two can never drift apart. Pure UI: the parent owns the draft and the Save button.
"use client"

import { BRAND_FOCUS_BORDER } from "@/components/admin/brand"
import { SettingsSwitch } from "@/components/admin/SettingsSwitch"

import {
  FEATURED_NOTE_MAX,
  enabledShishaScreens,
  shishaScreensError,
  type ShishaDisplaySettings,
} from "./shisha-display-types"

const FIELD = `w-full rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none ${BRAND_FOCUS_BORDER} disabled:bg-tint`

type NumberKey = "rotateBoardSeconds" | "rotateLoungeSeconds" | "flavoursSeconds" | "liveOrdersSeconds"

const SCREEN_COUNT = 4

function Seconds({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string
  value: number
  disabled?: boolean
  onChange: (n: number) => void
}) {
  const invalid = !(Number.isInteger(value) && value >= 5 && value <= 300)
  return (
    <label className="block space-y-1 text-sm">
      <span className="text-ink">{label}</span>
      <input
        type="number"
        min={5}
        max={300}
        className={FIELD}
        disabled={disabled}
        aria-invalid={invalid}
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
      />
      <span className={`block text-xs ${invalid ? "text-accent" : "text-ink-muted"}`}>
        {invalid ? "Whole number, 5 to 300." : "Between 5 and 300 seconds."}
      </span>
    </label>
  )
}

function ScreenRow({
  title,
  description,
  checked,
  disabled,
  onChange,
  children,
}: {
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (v: boolean) => void
  children?: React.ReactNode
}) {
  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{title}</p>
          <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
        </div>
        <div className="mt-0.5">
          <SettingsSwitch checked={checked} disabled={disabled} onChange={onChange} label={title} />
        </div>
      </div>
      {checked && children ? <div className="mt-3 space-y-3 border-l-2 border-line pl-4">{children}</div> : null}
    </div>
  )
}

export function ShishaScreensToShow({
  draft,
  set,
  saving,
  products,
}: {
  draft: ShishaDisplaySettings
  set: <K extends keyof ShishaDisplaySettings>(key: K, value: ShishaDisplaySettings[K]) => void
  saving: boolean
  products: Array<{ id: string; name: string }>
}) {
  const on = enabledShishaScreens(draft)
  const error = shishaScreensError(draft)
  const rotating = on.length > 1
  const seconds = (key: NumberKey, label: string) => (
    <Seconds label={label} value={draft[key]} disabled={saving} onChange={(n) => set(key, n)} />
  )
  // A featured flavour that was archived or sold out since it was picked is still shown in the
  // select (so it isn't silently dropped), marked so the owner can swap it.
  const featuredMissing = draft.featuredProductId !== null && !products.some((p) => p.id === draft.featuredProductId)

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-ink">Screens to show</h3>
        <p className="mt-0.5 text-xs text-ink-muted">
          Choose which screens are on the TV. The ones switched on take turns; a screen with nothing to show is skipped automatically.
        </p>
      </div>

      <p
        role={error ? "alert" : "status"}
        className={`rounded-md border px-3 py-2 text-xs ${error ? "border-accent text-accent" : "border-line bg-tint text-ink-muted"}`}
      >
        {error ?? `${on.length} of ${SCREEN_COUNT} screens in the rotation${rotating ? "." : ", so it stays on screen."}`}
      </p>

      <div className="divide-y divide-line rounded-lg border border-line bg-card px-4">
        <ScreenRow
          title="Board"
          description="Every hookah as a card with its own coal ring. The whole floor at a glance."
          checked={draft.showBoardScreen}
          disabled={saving}
          onChange={(v) => set("showBoardScreen", v)}
        >
          {rotating && seconds("rotateBoardSeconds", "Board (seconds)")}
        </ScreenRow>

        <ScreenRow
          title="Lounge"
          description="The session finishing soonest gets a big glowing ring, with every hookah in a live burn-down list beside it."
          checked={draft.showLoungeScreen}
          disabled={saving}
          onChange={(v) => set("showLoungeScreen", v)}
        >
          {rotating && seconds("rotateLoungeSeconds", "Lounge (seconds)")}
        </ScreenRow>

        <ScreenRow
          title="Menu board"
          description="Your available flavours and prices, set out like a menu. Out-of-stock flavours are left out."
          checked={draft.showFlavoursScreen}
          disabled={saving}
          onChange={(v) => set("showFlavoursScreen", v)}
        >
          <div className="rounded-lg border border-line px-3">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <p className="text-sm text-ink">Show prices</p>
              <SettingsSwitch
                checked={draft.showFlavourPrices}
                disabled={saving}
                onChange={(v) => set("showFlavourPrices", v)}
                label="Show prices on the menu board"
              />
            </div>
          </div>
          {rotating && seconds("flavoursSeconds", "Menu board (seconds)")}
        </ScreenRow>

        <ScreenRow
          title="Live orders + featured blend"
          description="Orders waiting or just served, beside the flavour you want to promote tonight."
          checked={draft.showLiveOrdersScreen}
          disabled={saving}
          onChange={(v) => set("showLiveOrdersScreen", v)}
        >
          <label className="block space-y-1 text-sm">
            <span className="text-ink">Featured blend</span>
            <select
              className={FIELD}
              disabled={saving}
              value={draft.featuredProductId ?? ""}
              onChange={(e) => set("featuredProductId", e.target.value === "" ? null : e.target.value)}
            >
              <option value="">None (show the lounge name instead)</option>
              {featuredMissing && <option value={draft.featuredProductId ?? ""}>Unavailable flavour (pick another)</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="block text-xs text-ink-muted">Its price comes from your flavour list. If it sells out, the screen drops it by itself.</span>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="text-ink">Note under the flavour</span>
            <input
              className={FIELD}
              disabled={saving}
              value={draft.featuredNote ?? ""}
              onChange={(e) => set("featuredNote", e.target.value)}
              placeholder="e.g. Smooth, floral and slow burning"
              maxLength={FEATURED_NOTE_MAX}
            />
          </label>
          {rotating && seconds("liveOrdersSeconds", "Live orders (seconds)")}
          <p className="text-xs text-ink-muted">
            Customer first names only appear here if “Customer first name” is on under What shows.
          </p>
        </ScreenRow>
      </div>
    </section>
  )
}
