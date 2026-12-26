"use client"

// app/display/[slug]/lounge/LoungeDisplayScreen.tsx
/**
 * Ambient, non-interactive TV for the lounge. Built the same way as the Shisha display:
 *   - theme tokens + contrast helpers come from ../displayTheme, so the text colour is never picked by hand;
 *   - polls fetchLoungeDisplayData() every POLL_MS, so settings, sessions and the plan catch up without
 *     anyone touching the TV (a downgrade or switch-off shows its message on the next poll);
 *   - the screens the owner switched on AND the plan includes take turns (settings.slides, decided on the server);
 *   - timers are NOT polled: they tick locally each second from the stored start/end, corrected by the
 *     server/TV clock difference.
 *
 * Status colours are fixed on purpose (blue = running, amber = nearly up, red = over, green = free, violet =
 * cleaning, grey = out of service): they carry meaning at a glance, so they are only nudged for contrast.
 * Motion (the flashing pod, the fade) is switched off under prefers-reduced-motion.
 */

import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"

import { DEFAULT_ACCENT, ensureContrast, hexToRgba, mixHex, resolveThemeTokens } from "../displayTheme"
import { fetchLoungeDisplayData, type LoungeDisplayData, type LoungeDisplayFailure } from "./actions"
import { LoungeDisplayMessage } from "./LoungeDisplayMessage"
import { LoungeDoorView } from "./LoungeDoorView"
import { LoungeFloorView } from "./LoungeFloorView"
import { STATE_ORDER, STATUS_BASE } from "./lounge-display-shared"

const POLL_MS = 10_000

const CSS = `
@keyframes lt-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes lt-pulse { 0%, 100% { opacity: 1 } 50% { opacity: 0.55 } }
.lt-fade { animation: lt-fade 1.1s ease both; width: 100%; height: 100%; }
.lt-pulse { animation: lt-pulse 2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .lt-fade, .lt-pulse { animation: none; } }
`

export function LoungeDisplayScreen({ slug, initialData }: { slug: string; initialData: LoungeDisplayData }) {
  const [data, setData] = useState<LoungeDisplayData>(initialData)
  const [online, setOnline] = useState(true)
  const [blocked, setBlocked] = useState<Exclude<LoungeDisplayFailure, "not_found"> | null>(null)
  // Starts at the server's clock so the first client render matches the server render.
  const [nowMs, setNowMs] = useState(initialData.serverNow)
  const [mounted, setMounted] = useState(false)
  const offsetRef = useRef(0) // serverNow - TV clock

  useEffect(() => {
    offsetRef.current = data.serverNow - Date.now()
  }, [data.serverNow])

  useEffect(() => {
    setMounted(true)
    const id = setInterval(() => setNowMs(Date.now() + offsetRef.current), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const result = await fetchLoungeDisplayData(slug)
        if (result.ok) {
          setData(result.data)
          setBlocked(null)
          setOnline(true)
        } else if (result.reason === "error") {
          // Keep the last good data rather than blank an unattended screen over a blip.
          setOnline(false)
        } else if (result.reason === "not_found") {
          setOnline(false)
        } else {
          setBlocked(result.reason)
        }
      } catch {
        setOnline(false)
      }
    }, POLL_MS)
    return () => clearInterval(id)
  }, [slug])

  // ---- Rotation: the screens that are on take turns ----
  const [slideIndex, setSlideIndex] = useState(0)
  const slides = data.slides
  const current = slides[slideIndex % Math.max(slides.length, 1)]
  const slideKey = current?.key
  const slideSeconds = current?.seconds ?? 20
  useEffect(() => {
    if (slides.length < 2) return
    const id = setTimeout(() => setSlideIndex((i) => (i + 1) % slides.length), slideSeconds * 1000)
    return () => clearTimeout(id)
  }, [slides.length, slideIndex, slideSeconds])

  // ---- Theme ----
  const theme = resolveThemeTokens(data.settings.theme, null)
  const accent = ensureContrast(data.branding.primaryColor || DEFAULT_ACCENT, theme.bgSolid, theme.fg, 3)
  const status = Object.fromEntries(STATE_ORDER.map((k) => [k, ensureContrast(STATUS_BASE[k], theme.bgSolid, theme.fg, 3)])) as Record<(typeof STATE_ORDER)[number], string>

  const stage: Record<string, string> = {
    "--u": "min(1vw, 1.7778vh)",
    "--fg": theme.fg,
    "--fg-70": hexToRgba(theme.fg, 0.7),
    "--fg-55": hexToRgba(theme.fg, 0.6),
    "--fg-10": hexToRgba(theme.fg, 0.1),
    "--track": hexToRgba(theme.fg, 0.12),
    "--card": mixHex(theme.bgSolid, theme.fg, 0.07),
    "--accent": accent,
    "--accent-10": hexToRgba(accent, 0.1),
    "--accent-28": hexToRgba(accent, 0.28),
    "--c-cleaning-45": hexToRgba(status.cleaning, 0.45),
    "--c-over-text": mixHex(status.over, theme.fg, 0.25),
  }
  for (const k of STATE_ORDER) {
    stage[`--c-${k}`] = status[k]
    stage[`--c-${k}-bg`] = hexToRgba(status[k], 0.16)
  }

  if (blocked) return <LoungeDisplayMessage reason={blocked} />

  const brandName = data.branding.displayName?.trim() || "Welcome"

  return (
    <main
      style={{
        ...(stage as CSSProperties),
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        background: theme.bgCss,
        color: theme.fg,
        fontFamily: "Inter, -apple-system, sans-serif",
      }}
    >
      <style>{CSS}</style>
      <div className="lt-fade" key={slideKey ?? "none"}>
        {slideKey === "door" ? (
          <LoungeDoorView data={data} nowMs={nowMs} mounted={mounted} brandName={brandName} />
        ) : (
          <LoungeFloorView data={data} nowMs={nowMs} mounted={mounted} online={online} brandName={brandName} />
        )}
      </div>
    </main>
  )
}
