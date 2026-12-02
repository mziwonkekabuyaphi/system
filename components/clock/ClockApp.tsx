"use client"

// components/clock/ClockApp.tsx
/**
 * The staff clock-in pad itself: enter PIN -> Enter -> confirmation
 * (clocked in / clocked out) -> auto-resets back to a blank pad.
 *
 * Talks to the tenant only via submitClockPin() in ../../app/clock/[slug]/
 * actions.ts, which re-resolves tenantId from `slug` on every call — this
 * component never holds or sends a tenantId itself.
 *
 * LOOK + WORDING: the server (app/clock/[slug]/page.tsx) resolves the
 * tenant's theme into CSS variables (`themeVars`, see clockSettings.ts) and
 * their wording overrides into `copy`. Nothing here hardcodes a color or a
 * piece of copy that a tenant can change. Text color is never admin-picked;
 * it's derived from the background by contrast, same as /display.
 */

import { useEffect, useRef, useState } from "react"
import type { CSSProperties } from "react"
import { pairClockDevice, submitClockPin, type ClockAction } from "@/app/clock/[slug]/actions"
import type { ClockCopy } from "@/app/clock/[slug]/clockSettings"

const PIN_LENGTH = 6
const CONFIRMATION_DISPLAY_MS = 3500

interface ClockAppProps {
  slug: string
  displayName: string
  logoUrl: string | null
  themeVars: CSSProperties
  bgSolid: string
  copy: ClockCopy
}

interface Confirmation {
  staffName: string
  action: ClockAction
  time: string
  hoursWorked?: number
  notice?: string
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

function formatHours(hours: number): string {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  if (h === 0) return `${m} min`
  if (m === 0) return `${h} hr`
  return `${h} hr ${m} min`
}

export function ClockApp({ slug, displayName, logoUrl, themeVars, bgSolid, copy }: ClockAppProps) {
  const [pin, setPin] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [pairOpen, setPairOpen] = useState(false)
  const [pairCode, setPairCode] = useState("")
  const [pairBusy, setPairBusy] = useState(false)
  const [pairMessage, setPairMessage] = useState<string | null>(null)

  // Don't leave the auto-return timer running if the tab unmounts.
  useEffect(() => () => { if (resetTimer.current) clearTimeout(resetTimer.current) }, [])

  function pressDigit(digit: string) {
    if (busy || confirmation) return
    setError(null)
    setPin((p) => (p.length >= PIN_LENGTH ? p : p + digit))
  }

  function backspace() {
    if (busy || confirmation) return
    setError(null)
    setPin((p) => p.slice(0, -1))
  }

  function clear() {
    if (busy || confirmation) return
    setError(null)
    setPin("")
  }

  async function submit() {
    if (pin.length !== PIN_LENGTH || busy) return
    setBusy(true)
    setError(null)

    const result = await submitClockPin(slug, pin)
    setBusy(false)
    setPin("")

    if (!result.ok) {
      // Wrong PIN uses the tenant's own wording; other errors keep the
      // server's message (those are about setup/outages, not branding).
      setError(result.code === "invalid_pin" ? copy.invalidPin : result.error)
      // The shop only accepts its own paired tablet: offer the pairing form right here.
      if (result.code === "device_not_registered") setPairOpen(true)
      return
    }

    setConfirmation(result.data)
    // A notice (e.g. "your last shift wasn't clocked out") needs longer to read.
    resetTimer.current = setTimeout(() => setConfirmation(null), result.data.notice ? CONFIRMATION_DISPLAY_MS * 2 : CONFIRMATION_DISPLAY_MS)
  }

  async function pair() {
    if (pairBusy || !pairCode.trim()) return
    setPairBusy(true)
    setPairMessage(null)
    const result = await pairClockDevice(slug, pairCode)
    setPairBusy(false)
    if (!result.ok) return setPairMessage(result.error)
    setPairCode("")
    setPairOpen(false)
    setError(null)
    setPairMessage("This tablet is set up. You can clock in now.")
  }

  return (
    <div className="clock" style={themeVars}>
      {confirmation ? (
        <div className="confirm">
          <p className="confirmAction">{confirmation.action === "in" ? copy.clockedIn : copy.clockedOut}</p>
          <h1 className="confirmName">{confirmation.staffName}</h1>
          <p className="confirmTime">at {formatTime(confirmation.time)}</p>
          {confirmation.action === "out" && confirmation.hoursWorked != null && (
            <p className="confirmHours">Worked {formatHours(confirmation.hoursWorked)}</p>
          )}
          {confirmation.notice && <p className="confirmHours">{confirmation.notice}</p>}
        </div>
      ) : (
        <div className="pad">
          {logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="logo" />
          )}
          <h1 className="shopName">{displayName}</h1>
          {copy.tagline && <p className="tagline">{copy.tagline}</p>}
          <p className="heading">{copy.title}</p>
          <p className="prompt">{copy.prompt}</p>

          <div className="dots" aria-hidden="true">
            {Array.from({ length: PIN_LENGTH }).map((_, i) => (
              <span key={i} className={`dot ${i < pin.length ? "filled" : ""}`} />
            ))}
          </div>

          {error && <p className="error" role="alert">{error}</p>}
          {busy && <p className="status">Checking…</p>}

          <div className="keys">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button key={d} type="button" className="key" onClick={() => pressDigit(d)} disabled={busy}>
                {d}
              </button>
            ))}
            <button type="button" className="key keyMuted" onClick={clear} disabled={busy}>
              Clear
            </button>
            <button type="button" className="key" onClick={() => pressDigit("0")} disabled={busy}>
              0
            </button>
            <button type="button" className="key keyMuted" onClick={backspace} disabled={busy} aria-label="Delete last digit">
              ⌫
            </button>
          </div>

          <button type="button" className="enter" onClick={submit} disabled={pin.length !== PIN_LENGTH || busy}>
            Enter
          </button>

          {pairMessage && !pairOpen && <p className="status">{pairMessage}</p>}
          {pairOpen ? (
            <div className="pair">
              <p className="status">A manager can give you a pairing code (Staff &gt; Timesheets).</p>
              <input
                className="pairInput"
                value={pairCode}
                onChange={(e) => setPairCode(e.target.value)}
                placeholder="Pairing code"
                autoCapitalize="characters"
                autoComplete="off"
                aria-label="Pairing code"
              />
              {pairMessage && <p className="error" role="alert">{pairMessage}</p>}
              <div className="pairRow">
                <button type="button" className="pairBtn" onClick={pair} disabled={pairBusy || !pairCode.trim()}>
                  {pairBusy ? "Pairing…" : "Pair this tablet"}
                </button>
                <button type="button" className="pairBtn" onClick={() => { setPairOpen(false); setPairMessage(null) }} disabled={pairBusy}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="pairLink" onClick={() => { setPairOpen(true); setPairMessage(null) }}>
              Set up this tablet
            </button>
          )}
        </div>
      )}

      <style jsx global>{`
        html,
        body {
          margin: 0;
          padding: 0;
          height: 100%;
          background: ${bgSolid};
          -webkit-tap-highlight-color: transparent;
          overscroll-behavior: none;
        }
      `}</style>

      <style jsx>{`
        .clock {
          min-height: 100vh;
          width: 100%;
          background: var(--clock-bg);
          color: var(--clock-fg);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 32px;
        }

        .pad {
          width: 100%;
          max-width: 380px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 6px;
        }

        .logo {
          max-height: 64px;
          max-width: 220px;
          object-fit: contain;
          margin-bottom: 8px;
          border-radius: 12px;
        }

        .shopName {
          font-size: 28px;
          font-weight: 700;
          margin: 0;
        }

        .tagline {
          font-size: 15px;
          color: var(--clock-fg-70);
          margin: 0;
        }

        .heading {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: var(--clock-accent);
          margin: 14px 0 0;
        }

        .prompt {
          font-size: 15px;
          color: var(--clock-fg-70);
          margin: 0 0 16px;
        }

        .dots {
          display: flex;
          gap: 12px;
          margin-bottom: 12px;
        }

        .dot {
          width: 16px;
          height: 16px;
          border-radius: 50%;
          border: 2px solid var(--clock-fg-28);
          background: transparent;
        }

        .dot.filled {
          background: var(--clock-accent);
          border-color: var(--clock-accent);
        }

        .error {
          color: var(--clock-error);
          font-size: 14px;
          font-weight: 600;
          margin: 0 0 8px;
          min-height: 18px;
        }

        .status {
          color: var(--clock-fg-70);
          font-size: 14px;
          margin: 0 0 8px;
        }

        .keys {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 14px;
          width: 100%;
          margin-top: 8px;
        }

        .key {
          min-height: 76px;
          border-radius: 16px;
          border: 1px solid var(--clock-line);
          background: var(--clock-surface);
          color: var(--clock-fg);
          font-size: 26px;
          font-weight: 600;
          cursor: pointer;
        }

        .key:active {
          background: var(--clock-surface-active);
        }

        .key:disabled {
          opacity: 0.5;
        }

        .keyMuted {
          font-size: 15px;
          font-weight: 600;
          color: var(--clock-fg-70);
        }

        .enter {
          margin-top: 20px;
          width: 100%;
          min-height: 68px;
          border: none;
          border-radius: 16px;
          background: var(--clock-accent);
          color: var(--clock-on-accent);
          font-size: 20px;
          font-weight: 700;
          cursor: pointer;
        }

        .enter:disabled {
          opacity: 0.4;
          cursor: default;
        }

        .pair {
          margin-top: 20px;
          width: 100%;
          text-align: center;
        }

        .pairInput {
          width: 100%;
          box-sizing: border-box;
          min-height: 52px;
          border-radius: 12px;
          border: 1px solid var(--clock-line);
          background: var(--clock-surface);
          color: var(--clock-fg);
          font-size: 20px;
          letter-spacing: 0.15em;
          text-align: center;
          text-transform: uppercase;
        }

        .pairRow {
          display: flex;
          gap: 10px;
          margin-top: 10px;
        }

        .pairBtn {
          flex: 1;
          min-height: 48px;
          border-radius: 12px;
          border: 1px solid var(--clock-line);
          background: var(--clock-surface);
          color: var(--clock-fg);
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
        }

        .pairBtn:disabled {
          opacity: 0.5;
        }

        .pairLink {
          margin-top: 18px;
          background: none;
          border: none;
          color: var(--clock-fg-70);
          font-size: 13px;
          text-decoration: underline;
          cursor: pointer;
        }

        .confirm {
          text-align: center;
        }

        .confirmAction {
          font-size: 18px;
          font-weight: 700;
          color: var(--clock-accent);
          margin: 0 0 8px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .confirmName {
          font-size: 42px;
          font-weight: 800;
          margin: 0 0 8px;
        }

        .confirmTime {
          font-size: 17px;
          color: var(--clock-fg-70);
          margin: 0;
        }

        .confirmHours {
          font-size: 17px;
          color: var(--clock-fg-70);
          margin: 8px 0 0;
        }
      `}</style>
    </div>
  )
}
