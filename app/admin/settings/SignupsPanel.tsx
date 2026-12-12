// app/admin/settings/SignupsPanel.tsx
"use client"

import { useState, useTransition } from "react"

import { deleteSignup, exportSignups, listSignups, setSignupStatus, type SignupList } from "@/app/admin/website/signup-actions"
import { SettingsCard, secondaryButtonClass } from "./ui"

/**
 * The owner's "Sign-ups" list (people who joined the WhatsApp list on the landing page). Personal data, so it is only loaded when the
 * owner asks for it, and everything runs through server actions that check their permission and tenant. They can download the people
 * who are currently subscribed, mark someone as opted out (they're then left out of downloads and the form won't subscribe them again),
 * put them back, or delete them for good.
 */
export function SignupsCard() {
  const [list, setList] = useState<SignupList | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [pending, start] = useTransition()

  const load = () => start(async () => {
    setError(""); setNotice("")
    const r = await listSignups()
    if (r.ok) setList(r.list)
    else setError(r.error)
  })

  const download = () => start(async () => {
    setError(""); setNotice("")
    const r = await exportSignups()
    if (!r.ok) return setError(r.error)
    const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `whatsapp-list-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
    setNotice(`Downloaded ${r.count} ${r.count === 1 ? "person" : "people"}. Opted-out people are never included.`)
  })

  const change = (id: string, status: "subscribed" | "unsubscribed") => start(async () => {
    setError(""); setNotice("")
    const r = await setSignupStatus(id, status)
    if (!r.ok) return setError(r.error)
    const next = await listSignups()
    if (next.ok) setList(next.list)
  })

  const remove = (id: string, label: string) => {
    if (!window.confirm(`Delete ${label} for good? Their number and consent record are removed.`)) return
    start(async () => {
      setError(""); setNotice("")
      const r = await deleteSignup(id)
      if (!r.ok) return setError(r.error)
      const next = await listSignups()
      if (next.ok) setList(next.list)
    })
  }

  return (
    <SettingsCard title="Sign-ups (WhatsApp list)" description="The people who joined your list from your landing page. This is personal information: keep it safe and only use it for what they agreed to.">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryButtonClass} onClick={load} disabled={pending}>{list ? "Refresh the list" : "Show sign-ups"}</button>
        {list && list.subscribed > 0 && <button type="button" className={secondaryButtonClass} onClick={download} disabled={pending}>Download subscribed people (CSV)</button>}
      </div>
      <p role="status" className="min-h-5 text-sm text-ink">{notice}</p>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {list && (
        <>
          <p className="text-sm text-ink"><b>{list.subscribed}</b> subscribed · <b>{list.unsubscribed}</b> opted out{list.truncated ? ` · showing the newest ${list.rows.length}` : ""}</p>
          {list.rows.length === 0 ? (
            <p className="text-sm text-ink-muted">Nobody has joined yet. Switch on “Newsletter sign-up” under Win more customers and publish your page.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-white">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">People who joined your WhatsApp list</caption>
                <thead className="border-b border-line text-xs uppercase tracking-wide text-ink-muted">
                  <tr><th scope="col" className="px-3 py-2">Name</th><th scope="col" className="px-3 py-2">WhatsApp number</th><th scope="col" className="px-3 py-2">Joined</th><th scope="col" className="px-3 py-2">Status</th><th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {list.rows.map((r) => {
                    const who = r.name || r.phone
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0">
                        <td className="px-3 py-2">{r.name || <span className="text-ink-muted">No name</span>}</td>
                        <td className="px-3 py-2 tabular-nums">{r.phone}</td>
                        <td className="px-3 py-2">{r.consentedAt.slice(0, 10)}</td>
                        <td className="px-3 py-2">{r.status === "subscribed" ? "Subscribed" : <span className="font-semibold text-amber-800">Opted out</span>}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {r.status === "subscribed" ? (
                            <button type="button" className="mr-3 underline underline-offset-4" disabled={pending} aria-label={`Mark ${who} as opted out`} onClick={() => change(r.id, "unsubscribed")}>Mark opted out</button>
                          ) : (
                            <button type="button" className="mr-3 underline underline-offset-4" disabled={pending} aria-label={`Put ${who} back on the list`} onClick={() => change(r.id, "subscribed")}>Put back</button>
                          )}
                          <button type="button" className="text-red-700 underline underline-offset-4" disabled={pending} aria-label={`Delete ${who}`} onClick={() => remove(r.id, who)}>Delete</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <ul className="grid list-disc gap-1 pl-5 text-xs text-ink-muted">
        <li>When someone replies STOP (or asks to be removed), tap “Mark opted out”. They’re then left out of downloads, and the website form will not add them again.</li>
        <li>If someone says the number wasn’t theirs, or asks you to delete their details, tap “Delete”.</li>
        <li>Put a way to opt out in every message you send, and only message people about what they signed up for.</li>
        <li>This list can’t be messaged from inside the app yet: download it and use your own WhatsApp Business tools.</li>
      </ul>
    </SettingsCard>
  )
}
