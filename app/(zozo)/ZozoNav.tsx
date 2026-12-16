"use client"

// app/(zozo)/ZozoNav.tsx
//
// The top bar of the ZozoApp platform site (/ and /pricing). Same behaviour as the Queue, Shisha and Lounge bars:
// on phones (860px and under) the links move into a dropdown that closes on a link tap, Escape, or a tap outside.
// The "Products" menu is built from modules.ts, so it always matches the module list on the page.

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react"
import { MODULES, SIGN_IN_URL, SIGN_UP_URL } from "./modules"
import styles from "./zozo.module.css"

export function ZozoNav() {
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
        <Link className={styles.brand} href="/" aria-label="ZozoApp home">
          <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
          <span>zozo<span className={styles.brandLight}>app</span></span>
        </Link>

        <nav
          id="zozo-nav-menu"
          className={`${styles.links} ${open ? styles.open : ""}`}
          aria-label="Main navigation"
          onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}
        >
          <Link className={styles.link} href="/" aria-current={pathname === "/" ? "page" : undefined}>Overview</Link>
          <Link className={styles.link} href="/#modules">Modules</Link>

          <details className={styles.products}>
            <summary className={styles.link}>
              Products <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <div className={styles.productsMenu}>
              {MODULES.map((m) =>
                m.href ? (
                  <Link key={m.key} href={m.href} className={styles.productItem} style={{ ["--a" as string]: m.accent }}>
                    <i aria-hidden="true" />
                    <span><b>{m.name}</b><small>{m.tagline}</small></span>
                  </Link>
                ) : (
                  <span key={m.key} className={`${styles.productItem} ${styles.productSoon}`} style={{ ["--a" as string]: m.accent }}>
                    <i aria-hidden="true" />
                    <span><b>{m.name}</b><small>Site coming soon</small></span>
                  </span>
                ),
              )}
            </div>
          </details>

          <Link className={styles.link} href="/pricing" aria-current={pathname === "/pricing" ? "page" : undefined}>Pricing</Link>
          <a className={`${styles.link} ${styles.menuOnly}`} href={SIGN_IN_URL}>Sign in</a>
        </nav>

        <div className={styles.actions}>
          <a className={styles.signIn} href={SIGN_IN_URL}>Sign in</a>
          <a className={styles.cta} href={SIGN_UP_URL}>Get started <ArrowUpRight size={15} /></a>
          <button
            ref={burgerRef}
            type="button"
            className={styles.burger}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="zozo-nav-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
    </header>
  )
}
