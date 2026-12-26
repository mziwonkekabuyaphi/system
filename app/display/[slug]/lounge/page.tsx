// app/display/[slug]/lounge/page.tsx
//
// Public, unauthenticated route for the Lounge TV. Same posture as app/display/[slug]/shisha/page.tsx: the
// tenant is resolved from (slug, status = 'active') on the server on every request. Checked inside
// fetchLoungeDisplayData(): the Lounge module is on, the owner has finished setup, the shop's Lounge PLAN
// includes the TV display, and the owner's "Screen switched on" toggle is on.

import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { fetchLoungeDisplayData } from "./actions"
import { LoungeDisplayMessage } from "./LoungeDisplayMessage"
import { LoungeDisplayScreen } from "./LoungeDisplayScreen"

// Always render fresh: the TV must never be served cached sessions.
export const dynamic = "force-dynamic"
export const revalidate = 0

type PageProps = { params: Promise<{ slug: string }> }

export const metadata: Metadata = {
  title: "Lounge display",
  robots: { index: false, follow: false },
}

export default async function LoungeDisplayPage({ params }: PageProps) {
  const { slug } = await params
  const result = await fetchLoungeDisplayData(slug)
  if (!result.ok) {
    if (result.reason === "not_found") notFound()
    return <LoungeDisplayMessage reason={result.reason} />
  }
  return <LoungeDisplayScreen slug={slug} initialData={result.data} />
}
