// app/admin/me/page.tsx
// "My work": the signed-in staff member's own rota, leave and payslips.
// Covered by app/admin/layout.tsx (needs a signed-in, approved shop member); the
// data actions identify the person from their login, never from the URL.

import { getMyWork } from "./my-actions"
import { MyWork } from "./MyWork"

export const dynamic = "force-dynamic"
export const metadata = { title: "My work" }

export default async function MyWorkPage() {
  const res = await getMyWork()
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-6 text-admin-text">
      <a href="/admin" className="text-sm text-ink-muted underline-offset-2 hover:underline">
        ← Back to the dashboard
      </a>
      {res.ok ? (
        <MyWork initial={res.data} />
      ) : (
        <p role="alert" className="mt-6 rounded-lg border border-line-strong bg-tint-2 p-4 text-sm text-ink">
          {res.error}
        </p>
      )}
    </main>
  )
}
