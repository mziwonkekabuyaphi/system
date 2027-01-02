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
  const base = site.canonicalHost
    ? `https://${site.canonicalHost}/menu`
    : `${host.startsWith("localhost") ? "http" : "https"}://${host}/menu/${encodeURIComponent(site.slug)}`
  const links = viewOnly
    ? [{ label: "View our menu", url: `${base}?view=1` }]
    : dineIn
      ? Array.from({ length: tables }, (_, i) => ({ label: `Table ${i + 1}`, url: `${base}?table=${i + 1}` }))
      : [{ label: "Scan to order", url: base }]
  const codes = await Promise.all(
    links.map(async (l) => ({
      ...l,
      src: await QRCode.toDataURL(l.url, {
        width: 480,
        margin: 2,
        color: { dark: "#1a1614", light: "#ffffff" },
      }),
    })),
  )

  return (
    <main className="min-h-screen bg-stone-50 p-6 text-stone-900 print:bg-white print:p-4">
      {/* Controls — hidden when printing */}
      <form className="mb-8 flex flex-wrap items-end gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm print:hidden">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Tables
          <input
            name="tables"
            type="number"
            min={1}
            max={100}
            defaultValue={tables}
            className="w-24 rounded-lg border border-stone-300 px-3 py-2 text-base outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm font-medium">
          <input name="view" type="checkbox" value="1" defaultChecked={viewOnly} className="size-4 rounded border-stone-300" />
          View only
        </label>
        <button
          type="submit"
          className="rounded-lg bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800"
        >
          Make codes
        </button>
        <p className="ml-auto self-center text-sm text-stone-500">Then print this page from your browser.</p>
      </form>

      {/* Print header */}
      <div className="mb-6 hidden print:block">
        <p className="text-lg font-bold">{site.name}</p>
        <p className="text-sm text-stone-500">Table QR codes · scan to open the menu</p>
      </div>

      <ul className="grid grid-cols-2 gap-5 sm:grid-cols-3 print:grid-cols-3 print:gap-4">
        {codes.map((q) => (
          <li
            key={q.url}
            className="break-inside-avoid rounded-2xl border border-stone-200 bg-white p-5 text-center shadow-sm print:border-stone-300 print:shadow-none"
          >
            <p className="mb-3 text-sm font-semibold tracking-wide text-stone-500">{site.name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={q.src} alt={`QR code: ${q.label}`} className="mx-auto w-full max-w-[11rem]" />
            <p className="mt-3 text-xl font-bold tracking-tight">{q.label}</p>
          </li>
        ))}
      </ul>
    </main>
  )
}
