"use client"

// app/shisha/ShishaNav.tsx
//
// The top bar for the Shisha site. Same behaviour as the ZozoQueue SiteNav: on phones (860px and
// under) the page links move into a dropdown that closes on a link tap, Escape, or a tap outside.
// The current page is worked out from the URL, so pages don't have to pass anything in.

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { ArrowUpRight, Menu, X } from "lucide-react"
import { ProductMenu } from "./ProductMenu"
import styles from "./shisha.module.css"

export const SIGN_IN_URL = "https://system-eta-azure.vercel.app/login"
export const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"

const LINKS = [
  { label: "Overview", href: "/shisha" },
  { label: "How it works", href: "/shisha/how-it-works" },
  { label: "Docs", href: "/shisha/guide" },
  { label: "Pricing", href: "/shisha/pricing" },
  { label: "Lounge ★", href: "/lounge" },
  { label: "Live demo", href: "/shisha/dashboard" },
] as const

export function ShishaNav() {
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
        <Link className={styles.brand} href="/shisha" aria-label="ZozoShisha home">
          <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
          <span>zozo<span className={styles.brandLight}>shisha</span></span>
        </Link>

        <nav
          id="shisha-nav-menu"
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
          <ProductMenu />
        </nav>

        <div className={styles.actions}>
          <a className={styles.signIn} href={SIGN_IN_URL}>Sign in</a>
          <a className={styles.cta} href="mailto:hello@ndithini.com?subject=Demo%20request">
            Book a demo <ArrowUpRight size={15} />
          </a>
          <button
            ref={burgerRef}
            type="button"
            className={styles.burger}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="shisha-nav-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
    </header>
  )
}
