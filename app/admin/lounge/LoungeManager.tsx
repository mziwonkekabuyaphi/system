// app/admin/lounge/LoungeManager.tsx
//
// The Lounge admin page: members list (verify ID, renew, suspend, ban), membership plans, and the
// buttons that open the four settings drawers. Loads its own data, so AdminView only passes the
// caller's permissions. Every action re-checks permission, module and the owner's terms server-side.
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { acceptLoungeTerms, addLoungePlan, archiveLoungePlan, loadLoungeSettings, updateLoungePlan, type PlanInput } from "./lounge-actions"
import { listLoungeMembers, setMemberPlan, setMemberStatus, verifyMemberId } from "./lounge-members-actions"
import { LoungeGettingStarted, type GettingStartedStep } from "./LoungeGettingStarted"
import { loadSetupProgress } from "./lounge-progress-actions"
import { LoungeSettingsDrawer, type LoungeSettingsSection } from "./LoungeSettingsDrawer"
import {
  DEFAULT_LOUNGE_SETTINGS,
  ID_CHECK_KINDS,
  ID_CHECK_LABEL,
  PLAN_PERIODS,
  formatMemberNo,
  parseMemberNo,
  type IdCheckKind,
  type LoungeMemberRow,
  type LoungeMemberStatus,
  type LoungePermissions,
  type LoungeTab,
  type SetupProgress,
  type LoungePlan,
  type LoungeSettings,
  type MemberStatusAction,
} from "./lounge-types"
import { BTN, BTN_PRIMARY, BTN_SMALL, FIELD, Field, dateText, money } from "./lounge-ui"

type Tab = "members" | "plans"
type Filter = "all" | "pending" | "active" | "expiring" | "expired" | "blocked"
type Message = { kind: "success" | "error"; text: string }

const STATUS_PILL: Record<LoungeMemberStatus, string> = {
  pending: "bg-tint text-ink",
  active: "bg-success/10 text-success",
  expired: "bg-tint text-ink-muted",
  suspended: "bg-tint text-ink-muted",
  banned: "bg-danger text-on-color",
  left: "bg-tint text-ink-muted",
}
const STATUS_LABEL: Record<LoungeMemberStatus, string> = {
  pending: "ID to check", active: "Active", expired: "Expired", suspended: "Suspended", banned: "Banned", left: "Left",
}
const DAY_MS = 86_400_000

const EMPTY_PLAN: PlanInput = { name: "", description: null, price: 0, period: "month", guestsAllowed: 1, isActive: true }

export function LoungeManager({ permissions, timezone, currency, onNavigate }: { permissions: LoungePermissions; timezone: string; currency: string; onNavigate?: (tab: LoungeTab) => void }) {
  const canOperate = permissions.operate || permissions.manage
  const canManage = permissions.manage

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [settings, setSettings] = useState<LoungeSettings>(DEFAULT_LOUNGE_SETTINGS)
  const [plans, setPlans] = useState<LoungePlan[]>([])
  const [members, setMembers] = useState<LoungeMemberRow[]>([])
  const [truncated, setTruncated] = useState(false)
  const [terms, setTerms] = useState<string>("")
  const [progress, setProgress] = useState<SetupProgress | null>(null)

  const [tab, setTab] = useState<Tab>("members")
  const [drawer, setDrawer] = useState<LoungeSettingsSection | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const [verifyKind, setVerifyKind] = useState<IdCheckKind>("sa_id")
  const [planForm, setPlanForm] = useState<(PlanInput & { id?: string }) | null>(null)

  const accepted = settings.termsAcceptedAt !== null

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [s, m, pr] = await Promise.all([
        loadLoungeSettings(),
        canOperate ? listLoungeMembers() : Promise.resolve(null),
        canManage ? loadSetupProgress().catch(() => null) : Promise.resolve(null),
      ])
      if (pr && pr.ok) setProgress(pr.progress)
      if (!s.ok) {
        setLoadError(s.error)
        return
      }
      setSettings(s.settings)
      setPlans(s.plans)
      setTerms(s.termsText)
      if (m && m.ok) {
        setMembers(m.members)
        setTruncated(m.truncated)
      } else {
        setMembers([])
        if (m && !m.ok) setLoadError(m.error)
      }
    } catch {
      setLoadError("Couldn't reach the server.")
    } finally {
      setLoading(false)
    }
  }, [canOperate, canManage])

  useEffect(() => {
    void load()
  }, [load])

  async function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    if (busy) return false
    setBusy(true)
    setMessage(null)
    try {
      const res = await action()
      if (res.ok) {
        setMessage({ kind: "success", text: done })
        await load()
        return true
      }
      setMessage({ kind: "error", text: res.error })
      return false
    } catch {
      setMessage({ kind: "error", text: "Something went wrong reaching the server. Please try again." })
      return false
    } finally {
      setBusy(false)
    }
  }

  const soon = (m: LoungeMemberRow) =>
    m.status === "active" && m.expiresAt !== null && new Date(m.expiresAt).getTime() - Date.now() <= settings.door.renewWarnDays * DAY_MS

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: members.length, pending: 0, active: 0, expiring: 0, expired: 0, blocked: 0 }
    for (const m of members) {
      if (m.status === "pending") c.pending++
      if (m.status === "active") c.active++
      if (soon(m)) c.expiring++
      if (m.status === "expired") c.expired++
      if (m.status === "banned" || m.status === "suspended") c.blocked++
    }
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps -- soon() reads settings.door.renewWarnDays
  }, [members, settings.door.renewWarnDays])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    return members.filter((m) => {
      if (filter === "pending" && m.status !== "pending") return false
      if (filter === "active" && m.status !== "active") return false
      if (filter === "expiring" && !soon(m)) return false
      if (filter === "expired" && m.status !== "expired") return false
      if (filter === "blocked" && m.status !== "banned" && m.status !== "suspended") return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        parseMemberNo(q, settings.idPrefix) === m.memberNo ||
        (digits.length >= 3 && (m.phone ?? "").replace(/\D/g, "").includes(digits))
      )
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- soon() reads settings.door.renewWarnDays
  }, [members, filter, query, settings.door.renewWarnDays, settings.idPrefix])

  function statusAction(m: LoungeMemberRow, action: MemberStatusAction, done: string) {
    let reason: string | undefined
    if (action === "ban") {
      const r = window.prompt(`Why is ${m.name} being banned? This is saved on their record.`)
      if (r === null) return
      reason = r
    } else if (action === "leave" && !window.confirm(`Remove ${m.name} from the lounge? Their Member ID stops working.`)) {
      return
    }
    void run(() => setMemberStatus({ memberId: m.id, action, reason }), done)
  }

  const steps: GettingStartedStep[] = [
    { id: "terms", title: "Accept the lounge terms", hint: "Read and accept the statement below. Nothing else works until you do.", done: accepted },
    { id: "plan", title: "Add a membership plan", hint: "A plan gives members an end date and a price.", done: plans.length > 0, action: { label: "Add a plan", run: () => setTab("plans") } },
    { id: "rules", title: "Write your house rules", hint: "Members agree to these when they join on WhatsApp.", done: settings.rulesText.trim().length > 0, action: { label: "Open General", run: () => setDrawer("general") } },
    { id: "pods", title: `Add your ${settings.labels.pod.toLowerCase()}s`, hint: `Floor > Floor setup. Add a ${settings.labels.zone.toLowerCase()} and the ${settings.labels.pod.toLowerCase()}s guests sit in.`, done: (progress?.pods ?? 0) > 0, action: onNavigate ? { label: "Go to Floor", run: () => onNavigate("loungeFloor") } : undefined },
    { id: "member", title: `Get your first ${settings.labels.member.toLowerCase()}`, hint: 'Message "member id" to your WhatsApp number from a phone. You get a Member ID card back.', done: members.length > 0 || (progress?.members ?? 0) > 0 },
    { id: "door", title: "Check someone in at the Door", hint: "Check their ID, scan the QR on the Member ID, press Check in.", done: (progress?.checkins ?? 0) > 0, action: onNavigate ? { label: "Go to Door", run: () => onNavigate("loungeDoor") } : undefined },
    { id: "session", title: "Start your first session", hint: `On the Floor, press Start session on a free ${settings.labels.pod.toLowerCase()} and pick who is sitting there.`, done: (progress?.sessions ?? 0) > 0, action: onNavigate ? { label: "Go to Floor", run: () => onNavigate("loungeFloor") } : undefined },
  ]

  const FILTERS: Array<[Filter, string]> = [
    ["all", "All"], ["pending", "ID to check"], ["active", "Active"], ["expiring", "Ending soon"], ["expired", "Expired"], ["blocked", "Suspended or banned"],
  ]

  if (loading) return <p className="py-16 text-center text-sm text-ink-muted">Loading…</p>
  if (loadError && members.length === 0 && plans.length === 0 && !accepted && !canManage) {
    return <p className="py-16 text-center text-sm text-accent">{loadError}</p>
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-1 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-admin-serif)] text-2xl text-ink">Lounge</h1>
          <p className="text-sm text-ink-muted">{settings.labels.members}, plans and house rules.</p>
        </div>
        {canManage && accepted && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN} onClick={() => setDrawer("door")}>Door rules</button>
            <button type="button" className={BTN} onClick={() => setDrawer("floor")}>Floor rules</button>
            <button type="button" className={BTN} onClick={() => setDrawer("pass")}>Member pass</button>
            <button type="button" className={BTN} onClick={() => setDrawer("wording")}>Wording and hours</button>
            <button type="button" className={BTN} onClick={() => setDrawer("general")}>General</button>
          </div>
        )}
      </div>

      {message && (
        <p role="status" className={`rounded-md border border-line bg-card px-3 py-2 text-sm ${message.kind === "success" ? "text-success" : "text-accent"}`}>
          {message.text}
        </p>
      )}
      {loadError && <p className="text-sm text-accent">{loadError}</p>}

      {canManage && <LoungeGettingStarted steps={steps} />}

      {!accepted ? (
        <div className="space-y-3 rounded-lg border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-ink">Before you start</h2>
          <p className="text-sm text-ink">{terms}</p>
          {canManage ? (
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void run(() => acceptLoungeTerms(), "Thanks. Your lounge is ready to set up.")}>
              I agree
            </button>
          ) : (
            <p className="text-sm text-ink-muted">The owner needs to accept this before the lounge can be used.</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex gap-1 border-b border-line">
            {(["members", "plans"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t ? "border-ink font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink"}`}
              >
                {t === "members" ? settings.labels.members : "Plans"}
              </button>
            ))}
          </div>

          {tab === "members" && (
            <section className="space-y-3">
              {!canOperate ? (
                <p className="text-sm text-ink-muted">You can view the setup but not the member list.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {FILTERS.map(([f, label]) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-ink bg-tint font-medium text-ink" : "border-line-strong text-ink-muted hover:bg-tint"}`}
                      >
                        {label} {counts[f]}
                      </button>
                    ))}
                    <input
                      className={`${FIELD} ml-auto !w-56`}
                      placeholder={`Search name, phone or ${formatMemberNo(7, settings.idPrefix)}`}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>

                  {visible.length === 0 ? (
                    <p className="rounded-lg border border-line bg-card px-4 py-10 text-center text-sm text-ink-muted">
                      {members.length === 0
                        ? `No ${settings.labels.members.toLowerCase()} yet. They join by messaging your WhatsApp number.`
                        : "No one matches this filter."}
                    </p>
                  ) : (
                    <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                      {visible.map((m) => (
                        <li key={m.id} className="space-y-2 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ink">
                                {m.name} <span className="font-normal text-ink-muted">{formatMemberNo(m.memberNo, settings.idPrefix)}</span>
                              </p>
                              <p className="text-xs text-ink-muted">
                                {[m.phone, m.planName, m.expiresAt ? `Ends ${dateText(m.expiresAt, timezone)}` : null].filter(Boolean).join(" · ") || "No plan yet"}
                              </p>
                              {m.status === "banned" && m.banReason && <p className="text-xs text-ink-muted">Reason: {m.banReason}</p>}
                              {m.status === "active" && !m.rulesCurrent && settings.door.rules !== "off" && (
                                <p className="text-xs text-accent">Hasn&apos;t agreed to the current house rules</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {soon(m) && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-medium text-ink">Renew soon</span>}
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_PILL[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {m.status === "pending" && (
                              verifyingId === m.id ? (
                                <>
                                  <select className={`${FIELD} !w-48`} value={verifyKind} onChange={(e) => setVerifyKind(e.target.value as IdCheckKind)} aria-label="Kind of ID checked">
                                    {ID_CHECK_KINDS.map((k) => <option key={k} value={k}>{ID_CHECK_LABEL[k]}</option>)}
                                  </select>
                                  <button
                                    type="button"
                                    className={BTN_PRIMARY}
                                    disabled={busy}
                                    onClick={async () => {
                                      if (await run(() => verifyMemberId({ memberId: m.id, kind: verifyKind }), `${m.name} is now active.`)) setVerifyingId(null)
                                    }}
                                  >
                                    I checked their ID
                                  </button>
                                  <button type="button" className={BTN_SMALL} onClick={() => setVerifyingId(null)}>Cancel</button>
                                </>
                              ) : (
                                <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => setVerifyingId(m.id)}>Verify ID</button>
                              )
                            )}
                            {canManage && m.status !== "banned" && m.status !== "left" && (
                              <select
                                className={`${FIELD} !w-44 !py-1 text-xs`}
                                aria-label={`Plan for ${m.name}`}
                                value=""
                                disabled={busy || plans.length === 0}
                                onChange={(e) => {
                                  const v = e.target.value
                                  if (!v) return
                                  void run(() => setMemberPlan({ memberId: m.id, planId: v === "none" ? null : v }), `Plan updated for ${m.name}.`)
                                }}
                              >
                                <option value="">{m.planId ? "Renew or change plan…" : "Give a plan…"}</option>
                                {plans.filter((p) => p.isActive).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                                {m.planId && <option value="none">No plan</option>}
                              </select>
                            )}
                            {canManage && m.status === "suspended" && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => statusAction(m, "reinstate", `${m.name} is back.`)}>Reinstate</button>}
                            {canManage && m.status === "banned" && <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => statusAction(m, "unban", `${m.name} is no longer banned.`)}>Lift ban</button>}
                            {canManage && m.status !== "banned" && m.status !== "suspended" && m.status !== "left" && (
                              <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => statusAction(m, "suspend", `${m.name} is suspended.`)}>Suspend</button>
                            )}
                            {canManage && m.status !== "banned" && m.status !== "left" && (
                              <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => statusAction(m, "ban", `${m.name} is banned.`)}>Ban</button>
                            )}
                            {canManage && m.status !== "left" && m.status !== "banned" && (
                              <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => statusAction(m, "leave", `${m.name} was removed.`)}>Remove</button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {truncated && <p className="text-xs text-ink-muted">Showing the 500 newest. Use search to find anyone else.</p>}
                </>
              )}
            </section>
          )}

          {tab === "plans" && (
            <section className="space-y-3">
              {plans.length === 0 && !planForm && (
                <p className="rounded-lg border border-line bg-card px-4 py-10 text-center text-sm text-ink-muted">
                  No plans yet. Add one so you can give members an end date.
                </p>
              )}
              {plans.length > 0 && (
                <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                  {plans.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-ink">
                          {p.name} {!p.isActive && <span className="font-normal text-ink-muted">(paused)</span>}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {money(p.price, currency)} per {p.period} · {p.guestsAllowed} {p.guestsAllowed === 1 ? "guest" : "guests"}
                          {p.description ? ` · ${p.description}` : ""}
                        </p>
                      </div>
                      {canManage && (
                        <div className="flex gap-2">
                          <button type="button" className={BTN_SMALL} onClick={() => setPlanForm({ id: p.id, name: p.name, description: p.description, price: p.price, period: p.period, guestsAllowed: p.guestsAllowed, isActive: p.isActive })}>Edit</button>
                          <button
                            type="button"
                            className={BTN_SMALL}
                            disabled={busy}
                            onClick={() => window.confirm(`Archive "${p.name}"? Members already on it keep it.`) && void run(() => archiveLoungePlan(p.id), "Plan archived.")}
                          >
                            Archive
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {canManage && !planForm && <button type="button" className={BTN} onClick={() => setPlanForm({ ...EMPTY_PLAN })}>Add a plan</button>}

              {canManage && planForm && (
                <div className="space-y-3 rounded-lg border border-line bg-card p-4">
                  <p className="text-sm font-medium text-ink">{planForm.id ? "Edit plan" : "New plan"}</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Name"><input className={FIELD} maxLength={40} value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></Field>
                    <Field label={`Price (${currency})`}>
                      <input type="number" min={0} step="0.01" className={FIELD} value={Number.isNaN(planForm.price) ? "" : planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value === "" ? Number.NaN : Number(e.target.value) })} />
                    </Field>
                    <Field label="Renews every">
                      <select className={FIELD} value={planForm.period} onChange={(e) => setPlanForm({ ...planForm, period: e.target.value as PlanInput["period"] })}>
                        {PLAN_PERIODS.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </Field>
                    <Field label="Guests allowed">
                      <input type="number" min={0} max={20} className={FIELD} value={Number.isNaN(planForm.guestsAllowed) ? "" : planForm.guestsAllowed} onChange={(e) => setPlanForm({ ...planForm, guestsAllowed: e.target.value === "" ? Number.NaN : Number(e.target.value) })} />
                    </Field>
                  </div>
                  <Field label="Short description (optional)">
                    <input className={FIELD} maxLength={200} value={planForm.description ?? ""} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value || null })} />
                  </Field>
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={planForm.isActive} onChange={(e) => setPlanForm({ ...planForm, isActive: e.target.checked })} />
                    Available to give to members
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={BTN_PRIMARY}
                      disabled={busy || !planForm.name.trim()}
                      onClick={async () => {
                        const { id, ...input } = planForm
                        const ok = await run(() => (id ? updateLoungePlan(id, input) : addLoungePlan(input)), id ? "Plan saved." : "Plan added.")
                        if (ok) setPlanForm(null)
                      }}
                    >
                      Save plan
                    </button>
                    <button type="button" className={BTN} disabled={busy} onClick={() => setPlanForm(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {drawer && (
        <LoungeSettingsDrawer
          open
          section={drawer}
          settings={settings}
          onClose={() => setDrawer(null)}
          onSaved={() => void load()}
        />
      )}
    </div>
  )
}
