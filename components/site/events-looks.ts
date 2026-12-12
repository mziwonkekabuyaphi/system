// components/site/events-looks.ts
//
// The looks of the Events landing page, as data. EventsTemplate reads one of these and draws the same sections in it, so
// adding a look means adding an entry here (plus its id in lib/site/types.ts and its fonts in EventsTemplate). Nothing here
// touches what a section SAYS or DOES: looks only change colours, type, shapes and the hero.
//
//   night      Neon night       the original deep-violet club page (the default, drawn exactly as before)
//   gold       Black & gold     champagne gala: serif type, gold hairlines, double-framed cards, centred hero
//   festival   Sunset poster    bright and loud: cream paper, chunky type, hard black outlines and offset shadows
//   warehouse  Warehouse        raw techno: mono type, grid lines, dashed ticket-stub cards, square corners
//   aurora     Aurora glass     northern-lights glow behind frosted glass, soft round shapes
//
// The owner's accent colour (Settings > Branding) still decides every button and badge in every look.

import type { CSSProperties } from "react"

import type { EventsLookId } from "@/lib/site/types"
import { EVENTS_PALETTE, type Palette } from "./shared-sections"

export type EventsFont = "night" | "gold" | "festival" | "warehouse" | "aurora"
export type HeroKind = "glow" | "frame" | "poster" | "grid"
type Skin = (accent: string, on: string) => CSSProperties

export interface EventsLook {
  id: EventsLookId
  dark: boolean
  /** Colours handed to the shared sections (highlights, team, reviews, FAQ, line-up, venue...). */
  pal: Palette
  /** The "Open now" pill sits on the hero card, which is a touch different from the page. */
  heroPills: Palette
  /** Body copy a notch brighter than `pal.muted`. */
  text2: string
  font: EventsFont
  /** Extra classes on every display heading ("uppercase" for the loud looks). */
  displayExtra: string
  /** Whether the date badge and numerals use the display face. */
  dateDisplay: boolean
  /** On a light card the owner's accent can be too pale to read as text; those looks print "accent text" in ink instead. */
  accentAsText: boolean
  /** Radius (and border) of event flyers and other pictures. */
  media: string
  card: { className: string; style: CSSProperties }
  btn: { className: string; style: Skin }
  date: { className: string; style: Skin }
  /** The ticket picker under an event. */
  panel: { className: string; background: string; border: string; stepClassName: string; stepBorder: string }
  hero: {
    kind: HeroKind
    box: { className: string; style: Skin }
    align: "left" | "center"
    kicker: { className: string; style: Skin }
    kickerPrefix: string
    headline: string
    /** Colour the overlay on a hero photo fades to. */
    fade: string
    /** Text colour on top of a hero photo, when the look has one (the poster look is light, but its photo overlay is dark). */
    onPhoto?: string
  }
  /** The decoration behind the top of the page. */
  backdrop: (accent: string) => CSSProperties
}

const NIGHT_PAL = EVENTS_PALETTE

const GOLD = "#C9A961"
const GOLD_DIM = "#8C7440"
const GOLD_LINE = "#3B3220"

const INK = "#1B1325"
const PAPER = "#FFF3DC"

export const EVENTS_LOOK_DATA: Record<EventsLookId, EventsLook> = {
  night: {
    id: "night",
    dark: true,
    pal: NIGHT_PAL,
    heroPills: { ...NIGHT_PAL, card: "#241D4A", line: "#3A3270" },
    text2: "#D6D0EE",
    font: "night",
    displayExtra: "",
    dateDisplay: false,
    accentAsText: true,
    media: "rounded-xl",
    card: { className: "rounded-2xl border p-5", style: { background: "rgba(255,255,255,.05)", borderColor: "rgba(255,255,255,.1)" } },
    btn: { className: "inline-block rounded-xl px-5 py-3 text-sm font-bold", style: (a, on) => ({ background: a, color: on }) },
    date: { className: "w-[76px] shrink-0 rounded-xl py-2.5 text-center font-extrabold", style: (a, on) => ({ background: a, color: on }) },
    panel: { className: "rounded-xl", background: "rgba(0,0,0,.2)", border: "rgba(255,255,255,.1)", stepClassName: "rounded-full", stepBorder: "rgba(255,255,255,.2)" },
    hero: {
      kind: "glow",
      box: { className: "rounded-3xl border", style: () => ({ background: "#171233", borderColor: "rgba(255,255,255,.1)" }) },
      align: "left",
      kicker: { className: "mb-2 text-xs font-semibold uppercase tracking-[0.2em]", style: (a) => ({ color: a }) },
      kickerPrefix: "",
      headline: "max-w-2xl text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl",
      fade: NIGHT_PAL.bg,
    },
    backdrop: (a) => ({ height: 560, opacity: 0.4, background: `radial-gradient(55% 60% at 80% 0%, ${a}, transparent), radial-gradient(40% 50% at 0% 20%, #4B2BD8, transparent)` }),
  },

  gold: {
    id: "gold",
    dark: true,
    pal: { bg: "#0A0908", ink: "#F6EFDD", muted: "#B8AD92", line: GOLD_LINE, card: "#121010", soft: "#1B1713", kicker: GOLD, band: "#141110", onBand: "#F6EFDD", shadow: "none" },
    heroPills: { bg: "#0A0908", ink: "#F6EFDD", muted: "#B8AD92", line: "#4A3E26", card: "#1B1713", soft: "#1B1713", kicker: GOLD, band: "#141110", onBand: "#F6EFDD", shadow: "none" },
    text2: "#DDD3BC",
    font: "gold",
    displayExtra: "",
    dateDisplay: true,
    accentAsText: true,
    media: "rounded-sm",
    card: { className: "rounded-sm border p-5", style: { background: "#121010", borderColor: GOLD_LINE, boxShadow: "inset 0 0 0 4px #0A0908, inset 0 0 0 5px #2A2416" } },
    btn: { className: "inline-block rounded-sm px-6 py-3 text-xs font-semibold uppercase tracking-[0.2em]", style: (a, on) => ({ background: a, color: on }) },
    date: { className: "w-[76px] shrink-0 rounded-sm border py-2.5 text-center font-semibold", style: () => ({ borderColor: GOLD, color: "#E6C987", background: "transparent" }) },
    panel: { className: "rounded-sm", background: "#0A0908", border: GOLD_LINE, stepClassName: "rounded-sm", stepBorder: GOLD_DIM },
    hero: {
      kind: "frame",
      box: { className: "rounded-sm border text-center", style: () => ({ background: "#121010", borderColor: GOLD_LINE, boxShadow: `inset 0 0 0 8px #0A0908, inset 0 0 0 9px ${GOLD_DIM}` }) },
      align: "center",
      kicker: { className: "mb-3 text-xs font-medium uppercase tracking-[0.35em]", style: () => ({ color: GOLD }) },
      kickerPrefix: "",
      headline: "mx-auto max-w-2xl text-4xl font-semibold leading-[1.1] sm:text-6xl",
      fade: "#0A0908",
    },
    backdrop: () => ({ height: 520, background: "radial-gradient(60% 55% at 50% 0%, rgba(201,169,97,.22), transparent)" }),
  },

  festival: {
    id: "festival",
    dark: false,
    pal: { bg: PAPER, ink: INK, muted: "#5E4E66", line: INK, card: "#FFFFFF", soft: "#FFE2B0", kicker: INK, band: INK, onBand: PAPER, shadow: `4px 4px 0 ${INK}` },
    heroPills: { bg: PAPER, ink: INK, muted: "#5E4E66", line: INK, card: "#FFFFFF", soft: "#FFE2B0", kicker: INK, band: INK, onBand: PAPER, shadow: "none" },
    text2: "#3F3247",
    font: "festival",
    displayExtra: "uppercase",
    dateDisplay: true,
    accentAsText: false,
    media: "rounded-xl border-2",
    card: { className: "rounded-2xl border-2 p-5", style: { background: "#FFFFFF", borderColor: INK, boxShadow: `6px 6px 0 ${INK}` } },
    btn: { className: "inline-block rounded-full border-2 px-6 py-3 text-sm font-extrabold uppercase tracking-wide", style: (a, on) => ({ background: a, color: on, borderColor: INK, boxShadow: `3px 3px 0 ${INK}` }) },
    date: { className: "w-[84px] shrink-0 -rotate-3 rounded-xl border-2 py-2.5 text-center", style: (a, on) => ({ background: a, color: on, borderColor: INK, boxShadow: `3px 3px 0 ${INK}` }) },
    panel: { className: "rounded-xl border-2", background: "#FFF3DC", border: INK, stepClassName: "rounded-full border-2", stepBorder: INK },
    hero: {
      kind: "poster",
      box: { className: "rounded-[28px] border-2", style: (a, on) => ({ background: a, color: on, borderColor: INK, boxShadow: `8px 8px 0 ${INK}` }) },
      align: "left",
      kicker: { className: "mb-4 inline-block -rotate-2 rounded-md border-2 px-3 py-1 text-xs font-extrabold uppercase tracking-widest", style: () => ({ background: INK, color: PAPER, borderColor: INK }) },
      kickerPrefix: "",
      headline: "max-w-3xl text-5xl font-extrabold leading-[0.92] sm:text-7xl",
      fade: INK,
      onPhoto: PAPER,
    },
    backdrop: () => ({
      height: 520,
      backgroundImage: `radial-gradient(circle, rgba(27,19,37,.16) 1.6px, transparent 1.7px)`,
      backgroundSize: "18px 18px",
      WebkitMaskImage: "linear-gradient(#000, transparent)",
      maskImage: "linear-gradient(#000, transparent)",
    }),
  },

  warehouse: {
    id: "warehouse",
    dark: true,
    pal: { bg: "#090A09", ink: "#E9EEE5", muted: "#9BA595", line: "#2B312A", card: "#10130F", soft: "#181C16", kicker: "#9BA595", band: "#10130F", onBand: "#E9EEE5", shadow: "none" },
    heroPills: { bg: "#090A09", ink: "#E9EEE5", muted: "#9BA595", line: "#39412F", card: "#181C16", soft: "#181C16", kicker: "#9BA595", band: "#10130F", onBand: "#E9EEE5", shadow: "none" },
    text2: "#C9D1C3",
    font: "warehouse",
    displayExtra: "uppercase",
    dateDisplay: true,
    accentAsText: true,
    media: "rounded-none",
    card: { className: "rounded-none border border-dashed p-5", style: { background: "#10130F", borderColor: "#3A4236" } },
    btn: { className: "inline-block rounded-none border px-5 py-3 text-xs font-bold uppercase tracking-[0.18em]", style: (a, on) => ({ background: a, color: on, borderColor: a }) },
    date: { className: "w-[76px] shrink-0 rounded-none border py-2.5 text-center font-bold", style: (a) => ({ borderColor: a, color: a, background: "transparent" }) },
    panel: { className: "rounded-none border-dashed", background: "#090A09", border: "#3A4236", stepClassName: "rounded-none", stepBorder: "#4A5444" },
    hero: {
      kind: "grid",
      box: { className: "rounded-none border", style: () => ({ background: "#10130F", borderColor: "#2B312A" }) },
      align: "left",
      kicker: { className: "mb-3 text-xs font-bold uppercase tracking-[0.25em]", style: (a) => ({ color: a }) },
      kickerPrefix: "> ",
      headline: "max-w-2xl text-3xl font-bold leading-[1.1] sm:text-5xl",
      fade: "#090A09",
    },
    backdrop: () => ({
      height: 560,
      backgroundImage: "linear-gradient(rgba(233,238,229,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(233,238,229,.05) 1px, transparent 1px)",
      backgroundSize: "36px 36px",
      WebkitMaskImage: "linear-gradient(#000, transparent)",
      maskImage: "linear-gradient(#000, transparent)",
    }),
  },

  aurora: {
    id: "aurora",
    dark: true,
    pal: { bg: "#070B1A", ink: "#F2F6FF", muted: "#B5C0DD", line: "rgba(255,255,255,.14)", card: "rgba(255,255,255,.06)", soft: "rgba(255,255,255,.09)", kicker: "#9FB0D9", band: "rgba(255,255,255,.07)", onBand: "#F2F6FF", shadow: "0 8px 32px rgba(0,0,0,.25)" },
    heroPills: { bg: "#070B1A", ink: "#F2F6FF", muted: "#B5C0DD", line: "rgba(255,255,255,.2)", card: "rgba(255,255,255,.1)", soft: "rgba(255,255,255,.1)", kicker: "#9FB0D9", band: "rgba(255,255,255,.07)", onBand: "#F2F6FF", shadow: "none" },
    text2: "#D5DCF2",
    font: "aurora",
    displayExtra: "",
    dateDisplay: true,
    accentAsText: true,
    media: "rounded-2xl",
    card: { className: "rounded-3xl border p-5 backdrop-blur-xl", style: { background: "rgba(255,255,255,.06)", borderColor: "rgba(255,255,255,.14)", boxShadow: "0 8px 32px rgba(0,0,0,.25)" } },
    btn: { className: "inline-block rounded-full px-6 py-3 text-sm font-bold", style: (a, on) => ({ background: a, color: on, boxShadow: `0 6px 24px ${a}55` }) },
    date: { className: "w-[76px] shrink-0 rounded-2xl py-2.5 text-center font-extrabold", style: (a, on) => ({ background: `linear-gradient(160deg, ${a}, ${a}B3)`, color: on }) },
    panel: { className: "rounded-2xl backdrop-blur-xl", background: "rgba(255,255,255,.06)", border: "rgba(255,255,255,.14)", stepClassName: "rounded-full", stepBorder: "rgba(255,255,255,.28)" },
    hero: {
      kind: "glow",
      box: { className: "rounded-[2rem] border backdrop-blur-xl", style: () => ({ background: "rgba(255,255,255,.06)", borderColor: "rgba(255,255,255,.14)", boxShadow: "0 8px 40px rgba(0,0,0,.3)" }) },
      align: "left",
      kicker: { className: "mb-3 inline-block rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em]", style: () => ({ background: "rgba(255,255,255,.1)", color: "#F2F6FF" }) },
      kickerPrefix: "",
      headline: "max-w-2xl text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl",
      fade: "#070B1A",
    },
    backdrop: (a) => ({
      height: 760,
      opacity: 0.55,
      background: `radial-gradient(45% 40% at 12% 8%, ${a}, transparent), radial-gradient(40% 38% at 88% 2%, #22D3EE, transparent), radial-gradient(42% 40% at 62% 38%, #A855F7, transparent)`,
    }),
  },
}

export const eventsLook = (id: string): EventsLook => EVENTS_LOOK_DATA[id as EventsLookId] ?? EVENTS_LOOK_DATA.night
