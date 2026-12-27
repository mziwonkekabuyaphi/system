import { dayLine, type EventDay } from "@/lib/services/event-days"

/** Each day with its own sold / capacity. */
export function DayList({ days, timezone, className = "" }: { days: EventDay[]; timezone: string; className?: string }) {
  if (days.length === 0) return null
  return (
    <ul className={`space-y-0.5 text-xs ${className}`}>
      {days.map((d) => (
        <li key={d.id} className="flex flex-wrap justify-between gap-x-3">
          <span>{dayLine(d, timezone)}</span>
          <span className="tabular-nums">{d.sold}/{d.capacity}{d.sold >= d.capacity ? " · full" : ""}</span>
        </li>
      ))}
    </ul>
  )
}
