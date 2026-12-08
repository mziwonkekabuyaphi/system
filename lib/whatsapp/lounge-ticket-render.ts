// lib/whatsapp/lounge-ticket-render.ts
/**
 * Member ID card for the Lounge module: PURE renderer (satori + resvg), no database or network.
 * Same engine, fonts, canvas (880px layout, 1320px PNG) and ResolvedTicketStyle as the event, booking
 * and table tickets. Everything arrives already formatted, and the wording is neutral on purpose:
 * it only says "Member ID", the member's name and number, plan, status and the QR code.
 */

import satori from "satori"
import { Resvg } from "@resvg/resvg-js"
import QRCode from "qrcode"
import fs from "fs"
import path from "path"

import { readableOn, type ResolvedTicketStyle } from "@/lib/whatsapp/booking-ticket-render"
import { renderEventTicketPngClassic } from "@/lib/whatsapp/event-ticket-render-classic"

const FONT_DIR = path.join(process.cwd(), "lib/whatsapp/fonts")

export interface RenderableMemberId {
  /** e.g. "M0007". */
  memberNo: string
  name: string
  planName: string | null
  /** "Active" or "ID to be checked" (already worded). */
  statusLabel: string
  /** true draws the status chip in the accent colour, false in neutral grey. */
  active: boolean
  /** e.g. "12 Jan 2026". null hides it. */
  memberSince: string | null
  /** e.g. "02 Mar 2027". null hides it. */
  validUntil: string | null
  visitsLabel: string | null
  /** The value in the QR code. */
  qrValue: string
  showTier: boolean
  showMemberSince: boolean
}

type Node = { type: string; props: Record<string, unknown> }

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function shade(hex: string, amount: number): string {
  const target = amount < 0 ? 0 : 255
  const t = Math.abs(amount)
  const out = rgb(hex).map((c) => Math.round(c + (target - c) * t))
  return `#${out.map((c) => c.toString(16).padStart(2, "0")).join("")}`
}

let fontCache: Parameters<typeof satori>[1]["fonts"] | null = null
function loadFonts(): Parameters<typeof satori>[1]["fonts"] {
  if (fontCache) return fontCache
  const read = (file: string) => fs.readFileSync(path.join(FONT_DIR, file))
  fontCache = [
    { name: "Inter", data: read("Inter-Regular.woff"), weight: 400, style: "normal" },
    { name: "Inter", data: read("Inter-Bold.woff"), weight: 700, style: "normal" },
    { name: "Inter", data: read("Inter-ExtraBold.woff"), weight: 800, style: "normal" },
    { name: "Playfair", data: read("PlayfairDisplay-ExtraBold.woff"), weight: 800, style: "normal" },
  ]
  return fontCache
}

const DEFAULT_FOOTER = "Show this at the door. Adults only."

const div = (style: Record<string, unknown>, children?: unknown): Node => ({
  type: "div",
  props: { style: { display: "flex", ...style }, ...(children === undefined ? {} : { children }) },
})

function tile(label: string, value: string, flex = 1): Node {
  return div(
    { flexDirection: "column", flex, background: "#f8fafc", border: "1px solid #e8edf4", borderRadius: 22, padding: "18px 24px" },
    [
      div({ fontSize: 20, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: 2.5 }, label),
      div({ fontSize: 32, fontWeight: 700, color: "#1e293b", marginTop: 6 }, value),
    ],
  )
}

function buildTree(style: ResolvedTicketStyle, m: RenderableMemberId, qrDataUrl: string): Node {
  const light = style.headerStyle === "light"
  const headerBg =
    style.headerStyle === "gradient"
      ? `linear-gradient(135deg, ${style.headerColor} 0%, ${shade(style.headerColor, -0.35)} 100%)`
      : light
        ? "#ffffff"
        : style.headerColor
  const onHeader = light ? style.headerColor : readableOn(style.headerColor)
  const accentText = readableOn(style.accentColor)
  const canvasBg = "#f4f6fa"

  const header = div(
    { alignItems: "center", gap: 22, padding: "30px 44px", background: headerBg, borderBottom: light ? "1px solid #eef2f8" : "none" },
    [
      style.showLogo && style.logoDataUri
        ? { type: "img", props: { src: style.logoDataUri, width: 84, height: 84, style: { display: "flex", borderRadius: 16, objectFit: "contain" } } }
        : null,
      div({ flexDirection: "column", flex: 1 }, [
        div({ fontSize: 38, fontWeight: 800, color: onHeader }, style.shopName),
        div({ fontSize: 22, fontWeight: 700, color: onHeader, opacity: 0.85, textTransform: "uppercase", letterSpacing: 3, marginTop: 4 }, style.eyebrow),
      ]),
    ].filter(Boolean),
  )

  const nameFont = m.name.length > 26 ? 44 : m.name.length > 16 ? 54 : 64
  const chipBg = m.active ? style.accentColor : "#e2e8f0"
  const chipFg = m.active ? accentText : "#334155"
  const hero = div({ flexDirection: "column", padding: "40px 44px 8px", gap: 16 }, [
    div({ alignItems: "center", gap: 16 }, [
      div({ padding: "10px 26px", borderRadius: 999, background: chipBg, color: chipFg, fontSize: 26, fontWeight: 800, textTransform: "uppercase", letterSpacing: 2 }, m.statusLabel),
      div({ fontSize: 30, fontWeight: 800, color: "#64748b", letterSpacing: 2 }, m.memberNo),
    ]),
    div({ fontFamily: "Playfair", fontSize: nameFont, fontWeight: 800, color: "#0f172a", lineHeight: 1.1 }, m.name),
  ])

  const row: Node[] = []
  if (m.showTier && m.planName) row.push(tile("Plan", m.planName, 1.3))
  if (m.validUntil) row.push(tile("Valid until", m.validUntil, 1))
  const row2: Node[] = []
  if (m.showMemberSince && m.memberSince) row2.push(tile("Member since", m.memberSince, 1))
  if (m.visitsLabel) row2.push(tile("Visits", m.visitsLabel, 1))
  const body = div(
    { flexDirection: "column", gap: 16, padding: "20px 44px 8px" },
    [row.length ? div({ gap: 16 }, row) : null, row2.length ? div({ gap: 16 }, row2) : null].filter(Boolean),
  )

  const tear = div({ position: "relative", height: 44, alignItems: "center", marginTop: 14 }, [
    div({ position: "absolute", left: -22, top: 0, width: 44, height: 44, borderRadius: 22, background: canvasBg }),
    div({ position: "absolute", right: -22, top: 0, width: 44, height: 44, borderRadius: 22, background: canvasBg }),
    div({ flex: 1, margin: "0 40px", borderTop: "3px dashed #d7dee9" }),
  ])

  const qrSection = div({ flexDirection: "column", alignItems: "center", padding: "14px 44px 30px", background: "#ffffff" }, [
    div({ background: "#ffffff", padding: 14, borderRadius: 26, border: "2px solid #e8edf4" }, { type: "img", props: { src: qrDataUrl, width: 400, height: 400 } }),
    div(
      { marginTop: 24, padding: "12px 30px", borderRadius: 999, background: style.accentColor, color: accentText, fontSize: 25, fontWeight: 700, letterSpacing: 0.5 },
      style.footerText || DEFAULT_FOOTER,
    ),
  ])

  const poweredBy: Node | null = style.showPoweredBy
    ? div({ justifyContent: "center", padding: "0 0 22px", fontSize: 20, color: "#64748b", fontWeight: 600, background: "#ffffff" }, [
        { type: "span", props: { style: { display: "flex", marginRight: 8 }, children: "Powered by" } },
        { type: "span", props: { style: { display: "flex", color: "#111827", fontWeight: 700 }, children: "ZozoApp" } },
      ])
    : null

  const card = div(
    { width: 800, flexDirection: "column", background: "#ffffff", fontFamily: "Inter", borderRadius: 36, overflow: "hidden", boxShadow: "0 30px 60px -20px rgba(0,0,0,0.28)" },
    [header, div({ height: 10, background: style.accentColor }), hero, body, tear, qrSection, poweredBy].filter(Boolean),
  )
  return div({ width: 880, flexDirection: "column", background: canvasBg, padding: 40 }, card)
}

/** Renders the Member ID to a PNG (880px layout, rasterised at 1320px wide like the other tickets). */
export async function renderMemberIdPng(style: ResolvedTicketStyle, m: RenderableMemberId): Promise<Buffer> {
  if (style.layout === "classic") {
    return renderEventTicketPngClassic(style, {
      eventName: m.name,
      priceLabel: null,
      dateLabel: m.validUntil ? `Valid until ${m.validUntil}` : m.statusLabel,
      timeLabel: "",
      location: null,
      tierName: m.showTier && m.planName ? m.planName : "Member",
      entriesLabel: m.statusLabel,
      customerName: null,
      phone: null,
      ticketLabel: m.memberNo,
      qrValue: m.qrValue,
    })
  }
  const qrDataUrl = await QRCode.toDataURL(m.qrValue, { errorCorrectionLevel: "M", margin: 1, width: 800 })
  const tree = buildTree(style, m, qrDataUrl)
  const svg = await satori(tree as unknown as Parameters<typeof satori>[0], { width: 880, fonts: loadFonts() })
  return new Resvg(svg, { fitTo: { mode: "width", value: 1320 } }).render().asPng()
}
