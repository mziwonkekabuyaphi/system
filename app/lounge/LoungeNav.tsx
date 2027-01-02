"use client"

// app/lounge/LoungeNav.tsx
//
// The top bar for the Lounge site. Same behaviour as ShishaNav and the ZozoQueue SiteNav: on phones (860px and
// under) the page links move into a dropdown that closes on a link tap, Escape, or a tap outside. The current page
// is worked out from the URL. The product switcher is the shared component, not a copy.

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { ArrowUpRight, Menu, X } from "lucide-react"

import { ProductSwitcher } from "@/components/marketing/ProductSwitcher"
import styles from "./lounge.module.css"

export const SIGN_IN_URL = "https://system-eta-azure.vercel.app/login"
export const GET_LOUNGE_MAILTO = "mailto:hello@ndithini.com?subject=Switch%20on%20ZozoShisha%20Lounge"

const LINKS = [
  { label: "← ZozoShisha", href: "/shisha" },
  { label: "Lounge home", href: "/lounge" },
  { label: "How it works", href: "/lounge/how-it-works" },
  { label: "Guide", href: "/lounge/guide" },
  { label: "Pricing", href: "/shisha/pricing" },
] as const

export function LoungeNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const barRef = useRef<HTMLElement>(null)
  const burgerRef = useRef<HTMLButtonElement>(null)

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

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 861px)")
    const onChange = () => mq.matches && setOpen(false)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  return (
    <header ref={barRef} className={styles.bar}>
      <div className={styles.barInner}>
        <Link className={styles.brand} href="/lounge" aria-label="ZozoShisha Lounge home">
          <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
          <span>zozo<span className={styles.brandLight}>shisha</span> lounge</span>
          <span className={styles.addOn}>Premium add-on</span>
        </Link>

        <nav
          id="lounge-nav-menu"
          className={`${styles.links} ${open ? styles.open : ""}`}
          aria-label="Main navigation"
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
        >
          {LINKS.map((l) => (
            <Link key={l.href} className={styles.link} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
          <a className={`${styles.link} ${styles.menuOnly}`} href={SIGN_IN_URL}>Sign in</a>
          <ProductSwitcher current="shisha" />
        </nav>

        <div className={styles.actions}>
          <a className={styles.signIn} href={SIGN_IN_URL}>Sign in</a>
          <a className={styles.cta} href={GET_LOUNGE_MAILTO}>
            Get Lounge <ArrowUpRight size={15} />
          </a>
          <button
            ref={burgerRef}
            type="button"
            className={styles.burger}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="lounge-nav-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
    </header>
  )
}
