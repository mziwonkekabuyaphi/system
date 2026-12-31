// app/queue/PhoneFrame.tsx: the iPhone shell shared by the product demos.
import type { ReactNode } from "react"
import s from "./phoneFrame.module.css"

export function PhoneFrame({ time = "14:24", light = false, children }: { time?: string; light?: boolean; children: ReactNode }) {
  return (
    <div className={s.phone}>
      <i className={s.action} /><i className={s.up} /><i className={s.down} /><i className={s.power} />
      <div className={s.screen} data-light={light || undefined}>
        <div className={s.status} aria-hidden="true">
          <span>{time}</span>
          <svg width="72" height="14" viewBox="0 0 72 14" fill="currentColor">
            <path d="M0 9h3v4H0zM5 7h3v6H5zM10 4h3v9h-3zM15 1h3v12h-3z" />
            <path d="M24 5q8-7 16 0l-2 2q-6-5-12 0zM28 9q4-3 8 0l-4 4z" />
            <rect x="46" y="1.5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".45" />
            <rect x="48" y="3.5" width="16" height="7" rx="2" />
            <path d="M69.5 5q2.5 2 0 4z" opacity=".45" />
          </svg>
        </div>
        <div className={s.island} aria-hidden="true" />
        {children}
        <div className={s.home} aria-hidden="true" />
      </div>
    </div>
  )
}
