"use client"

// app/queue/QueueNav.tsx
//
// THE top bar for the whole public site: landing page, How it works, Industries, Docs and Pricing.
// Every page uses this one component (and one stylesheet, queueNav.module.css), so the logo, font,
// sizes and links are identical wherever you are. Change a link or a button here and it changes everywhere.
// Each page passes `current` so its own link is highlighted.
// Phones (1080px and under): logo, Try it free and a burger button; the page links open in a dropdown
// (closes on a link tap, Escape, or a tap outside).

import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Menu, X } from "lucide-react"
import { ProductMenu } from "./ProductMenu"
import styles from "./queueNav.module.css"

const SIGN_IN_URL = "https://system-eta-azure.vercel.app/login"
const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"

const LINKS = [
  { key: "home", label: "Overview", href: "/queue" },
  { key: "features", label: "Features", href: "/queue/features" },
  { key: "how", label: "How it works", href: "/queue/how-it-works" },
  { key: "integrations", label: "Integrations", href: "/queue/integrations" },
  { key: "try", label: "Live demo", href: "/queue/dashboard" },
  { key: "industries", label: "Industries", href: "/queue/industries" },
  { key: "docs", label: "Docs", href: "/queue/docs" },
  { key: "pricing", label: "Pricing", href: "/queue/pricing" },
] as const

export type QueueNavPage = (typeof LINKS)[number]["key"] | "products"

export function QueueNav({ current }: { current: QueueNavPage }) {
  const [open, setOpen] = useState(false)
  const barRef = useRef<HTMLElement>(null)
  const burgerRef = useRef<HTMLButtonElement>(null)

  // While the menu is open: Escape closes it (focus returns to the burger), and so does a tap outside.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false)
        burgerRef.current?.focus()
      }
    }
    const onPointer = (e: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointer)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointer)
    }
  }, [open])

  // Widening the window to the desktop layout: reset the menu.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1081px)")
    const onChange = () => {
      if (mq.matches) setOpen(false)
    }
    mq.addEventListener?.("change", onChange)
    return () => mq.removeEventListener?.("change", onChange)
  }, [])

  return (
    <header ref={barRef} className={styles.bar}>
      <div className={styles.inner}>
        <a className={styles.brand} href="/queue" aria-label="ZozoQueue home">
          <span className={styles.mark} aria-hidden="true"><span /><span /><span /></span>
          <span>zozo<span className={styles.brandLight}>queue</span></span>
        </a>

        <nav
          id="site-nav-menu"
          className={`${styles.links} ${open ? styles.open : ""}`}
          aria-label="Main navigation"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setOpen(false)
          }}
        >
          <ProductMenu />
          {LINKS.map((l) => (
            <a key={l.key} className={styles.link} href={l.href} aria-current={l.key === current ? "page" : undefined}>
              {l.label}
            </a>
          ))}
          {/* Phones only: Sign in lives in the dropdown so the bar stays short */}
          <a className={`${styles.link} ${styles.menuOnly}`} href={SIGN_IN_URL}>Sign in</a>
        </nav>

        <div className={styles.actions}>
          <a className={styles.signIn} href={SIGN_IN_URL}>Sign in</a>
          <a className={styles.cta} href={SIGN_UP_URL}>Try it free <ArrowUpRight size={15} /></a>
          <button
            ref={burgerRef}
            type="button"
            className={styles.burger}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="site-nav-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
    </header>
  )
}
