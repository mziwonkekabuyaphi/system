// Printable QR codes for the digital menu, one per table. Public on purpose: it only encodes public menu links.
//   /menu/[slug]/qr?tables=12        table codes 1 to 12
//   /menu/[slug]/qr?tables=12&view=1 one view-only code
import type { Metadata } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import QRCode from "qrcode"

import { loadPublishedSite } from "@/lib/site/load-site"

export const metadata: Metadata = { title: "Menu QR codes", robots: { index: false } }

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ tables?: string; view?: string }> }

export default async function MenuQrPage({ params, searchParams }: Props) {
  const { slug } = await params
  const query = await searchParams
  const site = await loadPublishedSite(slug)
  if (!site || site.template !== "orders") notFound()

  const viewOnly = query.view === "1"
  const dineIn = Boolean(site.orderInfo?.dineIn)
  const tables = Math.min(100, Math.max(1, Math.floor(Number(query.tables)) || 10))
  const host = (await headers()).get("host") ?? ""
  const base = site.canonicalHost ? `https://${site.canonicalHost}/menu` : `${host.startsWith("localhost") ? "http" : "https"}://${host}/menu/${encodeURIComponent(site.slug)}`
  const links = viewOnly
    ? [{ label: "View our menu", url: `${base}?view=1` }]
    : dineIn
      ? Array.from({ length: tables }, (_, i) => ({ label: `Table ${i + 1}`, url: `${base}?table=${i + 1}` }))
      : [{ label: "Scan to order", url: base }]
  const codes = await Promise.all(links.map(async (l) => ({ ...l, src: await QRCode.toDataURL(l.url, { width: 480, margin: 2 }) })))

  return (
    <main className="min-h-screen bg-white p-6 text-black">
      <form className="mb-6 flex flex-wrap items-center gap-4 print:hidden">
        <label>Tables <input name="tables" type="number" min={1} max={100} defaultValue={tables} className="w-20 rounded border px-2 py-1" /></label>
        <label><input name="view" type="checkbox" value="1" defaultChecked={viewOnly} /> View only</label>
        <button className="rounded bg-black px-4 py-2 text-white">Make codes</button>
        <span className="text-sm">Then print this page from your browser.</span>
      </form>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {codes.map((q) => (
          <li key={q.url} className="break-inside-avoid rounded-xl border p-4 text-center">
            <p className="font-bold">{site.name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={q.src} alt={`QR code: ${q.label}`} className="mx-auto w-full max-w-56" />
            <p className="text-xl font-bold">{q.label}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
