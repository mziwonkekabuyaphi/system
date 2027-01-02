// app/admin/booking/TodayBookings.tsx
//
// The Appointments screen. Kept at this file/export name so AdminView's
// import and the "today" tab id don't change.
//
// Data: page.tsx loads a window of the shop's days (see
// BOOKING_WINDOW_DAYS_BACK/AHEAD in ./tz) already scoped to the active tenant
// on the server. Everything here — day/week navigation, search, filters,
// summary counts — is presentation over that window, never a security
// boundary. Actions go through the existing cancelBooking/completeBooking
// server actions, which re-check tenant, status and the cancellation window.
"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { AdminDialog } from "../AdminDialog"
import { NewAppointmentForm } from "./NewAppointmentDialog"
import { approveBooking, cancelBooking, completeBooking, declineBooking } from "../actions"
import {
  BOOKING_WINDOW_DAYS_AHEAD,
  BOOKING_WINDOW_DAYS_BACK,
  addDaysKey,
  dateKeyInTz,
  formatDateLong,
  formatDateShort,
  formatTime,
  startOfWeekKey,
} from "../tz"
import { BookingRulesDrawer } from "./BookingRulesDrawer"
import type { AdminBooking, AdminBookingSettings } from "../types"

type Status = AdminBooking["status"]
type Scope = "day" | "week"
type Notice = { kind: "success" | "error"; text: string }
type Action = "cancel" | "complete" | "approve" | "decline"

const STATUS_LABEL: Record<Status, string> = {
  confirmed: "Confirmed",
  awaiting_payment: "Awaiting payment",
  pending_approval: "Needs approval",
  completed: "Completed",
  cancelled: "Cancelled",
}

const STATUS_BADGE: Record<Status, string> = {
  confirmed: "bg-ink/[0.07] text-ink",
  awaiting_payment: "bg-amber-100 text-amber-800",
  pending_approval: "bg-amber-100 text-amber-800",
  completed: "bg-success/10 text-success",
  cancelled: "bg-accent/10 text-accent",
}

const FIELD =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink outline-none focus:border-accent"
// Dark theme only: hover gives a red edge + glow, and the primary button glows red.
const BTN =
  "rounded-md border border-line-strong bg-card px-3 py-1.5 text-sm text-ink transition-shadow hover:bg-tint disabled:cursor-not-allowed disabled:opacity-50 [[data-admin-theme=dark]_&]:hover:border-accent/50 [[data-admin-theme=dark]_&]:hover:shadow-[0_4px_14px_rgba(227,6,19,0.18)]"
const BTN_PRIMARY =
  "rounded-md bg-primary px-3 py-1.5 text-sm text-on-primary transition-shadow hover:bg-primary-hover-strong disabled:cursor-not-allowed disabled:opacity-50 [[data-admin-theme=dark]_&]:shadow-[0_4px_16px_rgba(227,6,19,0.35)]"
const BTN_DANGER =
  "rounded-md bg-accent px-3 py-1.5 text-sm text-on-color hover:bg-accent-alt-hover disabled:cursor-not-allowed disabled:opacity-50"

function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
}

function SummaryCard({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-lg border border-line border-l-[3px] border-l-accent bg-card px-4 py-3 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-admin-serif)] text-3xl tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
    </div>
  )
}

export function TodayBookings({
  initialBookings,
  timezone,
  bookingSettings,
  onBookingSettingsSaved,
  queueEnabled = true,
  onTakePayment,
}: {
  /** Set when the shop has the till and this person may sell. */
  onTakePayment?: (bookingId: string) => void
  initialBookings: AdminBooking[]
  timezone: string
  /** null unless the caller has settings.manage (same invariant as page.tsx), which hides the Booking rules button. */
  bookingSettings: AdminBookingSettings | null
  onBookingSettingsSaved: (next: AdminBookingSettings) => void
  /** Whether the shop runs Queue. Off hides the "Queue link" tab in Booking rules. */
  queueEnabled?: boolean
}) {
  // Right-hand overlay, same pattern as Shisha's "TV display".
  const [rulesOpen, setRulesOpen] = useState(false)
  const todayKey = dateKeyInTz(new Date(), timezone)
  const minKey = addDaysKey(todayKey, -BOOKING_WINDOW_DAYS_BACK)
  const maxKey = addDaysKey(todayKey, BOOKING_WINDOW_DAYS_AHEAD)

  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [scope, setScope] = useState<Scope>("day")
  const [search, setSearch] = useState("")
  const [serviceFilter, setServiceFilter] = useState("all")
  const [staffFilter, setStaffFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all")

  // Optimistic overlay: shows the result of a successful action immediately.
  // page.tsx's data is revalidated by the actions themselves, and the real
  // status then arrives through initialBookings, so this never goes stale.
  const [overrides, setOverrides] = useState<Record<string, Status>>({})
  const [notice, setNotice] = useState<Notice | null>(null)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null)
  const busyRef = useRef(false) // blocks a second submit before React re-renders

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (notice?.kind !== "success") return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  // ---- derived data -------------------------------------------------------
  const bookings = useMemo(
    () =>
      initialBookings.map((b) => ({
        ...b,
        status: overrides[b.id] ?? b.status,
        dayKey: dateKeyInTz(b.startTime, timezone),
      })),
    [initialBookings, overrides, timezone],
  )

  const rangeStart = scope === "week" ? startOfWeekKey(selectedDate) : selectedDate
  const rangeEnd = scope === "week" ? addDaysKey(rangeStart, 6) : selectedDate

  const inRange = useMemo(
    () => bookings.filter((b) => b.dayKey >= rangeStart && b.dayKey <= rangeEnd),
    [bookings, rangeStart, rangeEnd],
  )

  const counts = useMemo(
    () => ({
      scheduled: inRange.filter((b) => b.status !== "cancelled").length,
      completed: inRange.filter((b) => b.status === "completed").length,
      cancelled: inRange.filter((b) => b.status === "cancelled").length,
      // Across the whole loaded window (not just the selected day): confirmed
      // bookings that haven't started yet.
      upcoming: bookings.filter((b) => b.status === "confirmed" && new Date(b.startTime).getTime() > now).length,
    }),
    [inRange, bookings, now],
  )

  const serviceOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of bookings) m.set(b.serviceId ?? "none", b.serviceName)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [bookings])

  const staffOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of bookings) m.set(b.staffId, b.staffName)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [bookings])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const qDigits = q.replace(/\s+/g, "")
    return inRange.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false
      if (serviceFilter !== "all" && (b.serviceId ?? "none") !== serviceFilter) return false
      if (staffFilter !== "all" && b.staffId !== staffFilter) return false
      if (!q) return true
      return (
        (b.customerName ?? "").toLowerCase().includes(q) ||
        b.customerPhone.replace(/\s+/g, "").includes(qDigits) ||
        b.bookingReference.toLowerCase().includes(q) ||
        (b.ticketLabel ?? "").toLowerCase().includes(q) ||
        b.serviceName.toLowerCase().includes(q) ||
        b.staffName.toLowerCase().includes(q)
      )
    })
  }, [inRange, search, statusFilter, serviceFilter, staffFilter])

  const groups = useMemo(() => {
    const m = new Map<string, typeof visible>()
    for (const b of visible) m.set(b.dayKey, [...(m.get(b.dayKey) ?? []), b])
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [visible])

  const pendingApproval = useMemo(
    () => bookings.filter((b) => b.status === "pending_approval" && new Date(b.startTime).getTime() > now),
    [bookings, now],
  )

  const filtersActive =
    search.trim() !== "" || serviceFilter !== "all" || staffFilter !== "all" || statusFilter !== "all"

  const detailsBooking = detailsId ? (bookings.find((b) => b.id === detailsId) ?? null) : null
  const cancelTarget = confirmCancelId ? (bookings.find((b) => b.id === confirmCancelId) ?? null) : null

  // ---- navigation ---------------------------------------------------------
  const step = scope === "week" ? 7 : 1
  const clamp = (key: string) => (key < minKey ? minKey : key > maxKey ? maxKey : key)
  const goPrev = () => setSelectedDate((d) => clamp(addDaysKey(d, -step)))
  const goNext = () => setSelectedDate((d) => clamp(addDaysKey(d, step)))
  const canPrev = rangeStart > minKey
  const canNext = rangeEnd < maxKey

  const heading =
    scope === "week"
      ? `${formatDateShort(rangeStart)} – ${formatDateShort(rangeEnd)}`
      : selectedDate === todayKey
        ? `Today · ${formatDateLong(selectedDate)}`
        : formatDateLong(selectedDate)

  // ---- actions ------------------------------------------------------------
  async function run(action: Action, id: string) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy({ id, action })
    setDialogError(null)
    try {
      const result =
        action === "cancel"
          ? await cancelBooking(id)
          : action === "approve"
            ? await approveBooking(id)
            : action === "decline"
              ? await declineBooking(id)
              : await completeBooking(id)
      if (result.ok) {
        const next: Status = action === "approve" ? "confirmed" : action === "complete" ? "completed" : "cancelled"
        setOverrides((prev) => ({ ...prev, [id]: next }))
        setNotice({
          kind: "success",
          text:
            action === "cancel"
              ? "Appointment cancelled."
              : action === "approve"
                ? "Booking approved. The customer has been told."
                : action === "decline"
                  ? "paid" in result && result.paid
                    ? "Booking declined and the customer told. They had already paid, so remember to refund them from your payment provider."
                    : "Booking declined and the customer told."
                  : "Appointment marked as completed.",
        })
        setConfirmCancelId(null)
      } else if (action === "cancel") {
        // Shown inside the confirm dialog so the reason (e.g. the cancellation
        // window) is next to the button that triggered it.
        setDialogError(result.error)
      } else {
        setNotice({
          kind: "error",
          text:
            action === "complete"
              ? `Couldn't mark that appointment as completed: ${result.error}`
              : `Couldn't ${action} that booking: ${result.error}`,
        })
      }
    } catch {
      const text = "Something went wrong reaching the server. Please try again."
      if (action === "cancel") setDialogError(text)
      else setNotice({ kind: "error", text })
    } finally {
      busyRef.current = false
      setBusy(null)
    }
  }

  const anyBusy = busy !== null
  const label = (b: { customerName: string | null; customerPhone: string }) => b.customerName ?? b.customerPhone

  // ---- render -------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-[family-name:var(--font-admin-serif)] text-xl text-ink">Appointments</h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            Scheduled visits for your shop. Customers book through WhatsApp or the kiosk; you can also book for them,
            and complete or cancel appointments here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {bookingSettings && (
            <button type="button" onClick={() => setRulesOpen(true)} className={BTN}>
              Booking rules
            </button>
          )}
          <a href="/admin/day" className={BTN}>
            Staff day view
          </a>
          <a href="/admin/booking/scan" className={BTN}>
            Scan ticket
          </a>
          <button type="button" onClick={() => setNewOpen(true)} className={BTN_PRIMARY}>
            New appointment
          </button>
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-md px-3 py-2 text-sm ${
            notice.kind === "error" ? "bg-accent/10 text-accent" : "bg-success/10 text-success"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 underline underline-offset-2">
            Dismiss
          </button>
        </div>
      )}

      {pendingApproval.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900">
          <span>
            {pendingApproval.length === 1
              ? "1 booking is waiting for your approval."
              : `${pendingApproval.length} bookings are waiting for your approval.`}
          </span>
          <button type="button" onClick={() => setStatusFilter("pending_approval")} className="underline underline-offset-2">
            Show them
          </button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label={scope === "week" ? "This week" : selectedDate === todayKey ? "Today" : "This day"}
          value={counts.scheduled}
          hint="Not cancelled"
        />
        <SummaryCard label="Upcoming" value={counts.upcoming} hint={`Confirmed, next ${BOOKING_WINDOW_DAYS_AHEAD} days`} />
        <SummaryCard label="Completed" value={counts.completed} hint={scope === "week" ? "This week" : "This day"} />
        <SummaryCard label="Cancelled" value={counts.cancelled} hint={scope === "week" ? "This week" : "This day"} />
      </div>

      {/* Date navigation */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" onClick={goPrev} disabled={!canPrev} className={BTN} aria-label={`Previous ${scope}`}>
            ←
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(todayKey)}
            disabled={selectedDate === todayKey}
            className={BTN}
          >
            Today
          </button>
          <button type="button" onClick={goNext} disabled={!canNext} className={BTN} aria-label={`Next ${scope}`}>
            →
          </button>
        </div>
        <input
          type="date"
          value={selectedDate}
          min={minKey}
          max={maxKey}
          onChange={(e) => e.target.value && setSelectedDate(clamp(e.target.value))}
          aria-label="Jump to date"
          className={FIELD}
        />
        <div className="flex overflow-hidden rounded-md border border-line-strong" role="group" aria-label="View">
          {(["day", "week"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setScope(s)}
              aria-pressed={scope === s}
              className={`px-3 py-1.5 text-sm ${
                scope === s ? "bg-primary text-on-primary" : "bg-card text-ink hover:bg-tint"
              }`}
            >
              {s === "day" ? "Day" : "Week"}
            </button>
          ))}
        </div>
        <p className="ml-auto text-sm text-ink-muted">{heading}</p>
      </div>

      {/* Search + filters */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, ticket or reference"
          aria-label="Search appointments"
          className={`${FIELD} min-w-[14rem] flex-1`}
        />
        <select value={serviceFilter} onChange={(e) => setServiceFilter(e.target.value)} aria-label="Filter by service" className={FIELD}>
          <option value="all">All services</option>
          {serviceOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} aria-label="Filter by staff" className={FIELD}>
          <option value="all">All staff</option>
          {staffOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "all" | Status)}
          aria-label="Filter by status"
          className={FIELD}
        >
          <option value="all">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="awaiting_payment">Awaiting payment</option>
          <option value="pending_approval">Needs approval</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {filtersActive && (
          <button
            type="button"
            onClick={() => {
              setSearch("")
              setServiceFilter("all")
              setStaffFilter("all")
              setStatusFilter("all")
            }}
            className="text-sm text-accent underline underline-offset-4"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* List */}
      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-5 py-10 text-center text-ink-muted">
          {filtersActive && inRange.length > 0
            ? "No appointments match these filters."
            : scope === "week"
              ? "Nothing on the book this week."
              : selectedDate === todayKey
                ? "Nothing on the book today."
                : "Nothing on the book for this day."}
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([dayKey, rows]) => (
            <section key={dayKey}>
              {scope === "week" && (
                <h3 className="mb-2 text-sm font-semibold text-ink">
                  {dayKey === todayKey ? `Today · ${formatDateShort(dayKey)}` : formatDateShort(dayKey)}
                  <span className="ml-2 font-normal text-ink-muted">{rows.length}</span>
                </h3>
              )}
              <ul className="divide-y divide-line rounded-lg border border-line bg-card">
                {rows.map((b) => {
                  const rowBusy = busy?.id === b.id
                  const minutes = Math.round((new Date(b.endTime).getTime() - new Date(b.startTime).getTime()) / 60000)
                  return (
                    <li
                      key={b.id}
                      className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => setDetailsId(b.id)}
                        className="flex min-w-0 flex-1 items-start gap-4 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <div className="w-14 shrink-0">
                          <p className="text-[0.95rem] tabular-nums text-ink">{formatTime(b.startTime, timezone)}</p>
                          <p className="text-xs tabular-nums text-ink-muted">{minutes} min</p>
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-[1.02rem] ${
                              b.status === "cancelled" ? "text-ink-muted line-through decoration-ink-muted/60" : "text-ink"
                            }`}
                          >
                            {b.serviceName}
                          </p>
                          <p className="truncate text-sm text-ink-muted">
                            {label(b)} · {b.staffName}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {b.ticketLabel ? `${b.ticketLabel} · ` : ""}Ref {b.bookingReference}
                          </p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-3 sm:justify-end">
                        <StatusBadge status={b.status} />
                        {onTakePayment && (b.status === "confirmed" || b.status === "completed") && (
                          <button type="button" onClick={() => onTakePayment(b.id)} disabled={anyBusy} className={BTN_PRIMARY}>
                            Take payment
                          </button>
                        )}
                        {b.status === "pending_approval" && (
                          <>
                            <button type="button" onClick={() => run("approve", b.id)} disabled={anyBusy} className={BTN_PRIMARY}>
                              {rowBusy && busy?.action === "approve" ? "Approving…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm("Decline this booking? The customer will be told and the time is released.")) void run("decline", b.id)
                              }}
                              disabled={anyBusy}
                              className="rounded-md px-2 py-1.5 text-sm text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent disabled:opacity-50"
                            >
                              {rowBusy && busy?.action === "decline" ? "Declining…" : "Decline"}
                            </button>
                          </>
                        )}
                        {b.status === "confirmed" && (
                          <>
                            <button
                              type="button"
                              onClick={() => run("complete", b.id)}
                              disabled={anyBusy}
                              className={BTN}
                            >
                              {rowBusy && busy?.action === "complete" ? "Completing…" : "Complete"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDialogError(null)
                                setConfirmCancelId(b.id)
                              }}
                              disabled={anyBusy}
                              className="rounded-md px-2 py-1.5 text-sm text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* New appointment — availability, staff assignment and every booking
          rule come from lib/services/booking.ts via createAdminBooking(). */}
      <AdminDialog open={newOpen} title="New appointment" onClose={() => setNewOpen(false)}>
        <NewAppointmentForm
          onClose={() => setNewOpen(false)}
          onCreated={({ bookingReference, ticketLabel, startTime, dateISO, created, skipped }) => {
            setNewOpen(false)
            setNotice({
              kind: skipped.length > 0 ? "error" : "success",
              text:
                created > 1 || skipped.length > 0
                  ? `${created} appointment${created === 1 ? "" : "s"} booked from ${formatDateShort(dateISO)} at ${formatTime(startTime, timezone)} (ref ${bookingReference}).` +
                    (skipped.length > 0
                      ? ` Skipped: ${skipped.map((s) => `${formatDateShort(s.dateISO)} (${s.reason})`).join(", ")}.`
                      : "")
                  : `Appointment booked for ${formatDateShort(dateISO)} at ${formatTime(startTime, timezone)} (${ticketLabel ? `ticket ${ticketLabel}, ` : ""}ref ${bookingReference}).`,
            })
            if (dateISO >= minKey && dateISO <= maxKey) setSelectedDate(dateISO)
          }}
        />
      </AdminDialog>

      {/* Details */}
      <AdminDialog
        open={detailsBooking !== null}
        title="Appointment details"
        onClose={() => setDetailsId(null)}
        footer={
          detailsBooking?.status === "pending_approval" ? (
            <>
              <button type="button" onClick={() => setDetailsId(null)} className={BTN}>
                Close
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={async () => {
                  const id = detailsBooking.id
                  if (!window.confirm("Decline this booking? The customer will be told and the time is released.")) return
                  await run("decline", id)
                  setDetailsId(null)
                }}
                className={BTN}
              >
                Decline…
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={async () => {
                  const id = detailsBooking.id
                  await run("approve", id)
                  setDetailsId(null)
                }}
                className={BTN_PRIMARY}
              >
                {busy?.action === "approve" ? "Approving…" : "Approve booking"}
              </button>
            </>
          ) : detailsBooking?.status === "confirmed" ? (
            <>
              <button type="button" onClick={() => setDetailsId(null)} className={BTN}>
                Close
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => {
                  setDialogError(null)
                  setConfirmCancelId(detailsBooking.id)
                  setDetailsId(null)
                }}
                className={BTN}
              >
                Cancel appointment…
              </button>
              <button
                type="button"
                disabled={anyBusy}
                onClick={async () => {
                  const id = detailsBooking.id
                  await run("complete", id)
                  setDetailsId(null)
                }}
                className={BTN_PRIMARY}
              >
                {busy?.action === "complete" ? "Completing…" : "Mark completed"}
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setDetailsId(null)} className={BTN}>
              Close
            </button>
          )
        }
      >
        {detailsBooking && (
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2">
            <dt className="text-ink-muted">Status</dt>
            <dd>
              <StatusBadge status={detailsBooking.status} />
            </dd>
            <dt className="text-ink-muted">Customer</dt>
            <dd>{detailsBooking.customerName ?? "No name on file"}</dd>
            <dt className="text-ink-muted">Phone</dt>
            <dd>
              {detailsBooking.customerPhone ? (
                <a href={`tel:${detailsBooking.customerPhone}`} className="underline underline-offset-2">
                  {detailsBooking.customerPhone}
                </a>
              ) : (
                "—"
              )}
            </dd>
            <dt className="text-ink-muted">Service</dt>
            <dd>{detailsBooking.serviceName}</dd>
            <dt className="text-ink-muted">Staff</dt>
            <dd>{detailsBooking.staffName}</dd>
            <dt className="text-ink-muted">Date</dt>
            <dd>{formatDateLong(detailsBooking.dayKey)}</dd>
            <dt className="text-ink-muted">Time</dt>
            <dd className="tabular-nums">
              {formatTime(detailsBooking.startTime, timezone)} – {formatTime(detailsBooking.endTime, timezone)}
            </dd>
            {detailsBooking.ticketLabel && (
              <>
                <dt className="text-ink-muted">Ticket</dt>
                <dd className="font-mono">{detailsBooking.ticketLabel}</dd>
              </>
            )}
            <dt className="text-ink-muted">Reference</dt>
            <dd className="font-mono">{detailsBooking.bookingReference}</dd>
          </dl>
        )}
      </AdminDialog>

      {/* Cancel confirmation */}
      <AdminDialog
        open={cancelTarget !== null}
        title="Cancel this appointment?"
        onClose={() => !anyBusy && setConfirmCancelId(null)}
        footer={
          <>
            <button type="button" onClick={() => setConfirmCancelId(null)} disabled={anyBusy} className={BTN}>
              Keep appointment
            </button>
            <button
              type="button"
              onClick={() => cancelTarget && run("cancel", cancelTarget.id)}
              disabled={anyBusy}
              className={BTN_DANGER}
            >
              {busy?.action === "cancel" ? "Cancelling…" : "Cancel appointment"}
            </button>
          </>
        }
      >
        {cancelTarget && (
          <>
            <p>
              {cancelTarget.serviceName} for <strong>{label(cancelTarget)}</strong> at{" "}
              {formatTime(cancelTarget.startTime, timezone)} on {formatDateShort(cancelTarget.dayKey)}.
            </p>
            <p className="mt-2 text-ink-muted">This can&apos;t be undone from here.</p>
            {dialogError && (
              <p role="alert" className="mt-3 rounded-md bg-accent/10 px-3 py-2 text-accent">
                {dialogError}
              </p>
            )}
          </>
        )}
      </AdminDialog>

      {/* Booking rules: right-hand overlay panel */}
      {bookingSettings && (
        <BookingRulesDrawer
          open={rulesOpen}
          onClose={() => setRulesOpen(false)}
          settings={bookingSettings}
          onSaved={onBookingSettingsSaved}
          queueEnabled={queueEnabled}
        />
      )}
    </div>
  )
}
