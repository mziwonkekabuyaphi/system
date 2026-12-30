import type { ReactNode } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { Familjen_Grotesk } from "next/font/google"
import { ProductSwitcher } from "@/components/marketing/ProductSwitcher"
import s from "./zozostaff.module.css"

const font = Familjen_Grotesk({ subsets: ["latin"], display: "swap" })

export const metadata: Metadata = {
  title: "ZozoStaff: clock-in, rosters, leave and payslips",
  description: "Staff clock in with a PIN, swap shifts and book leave. Their hours flow into payslips with overtime, PAYE and UIF worked out.",
  openGraph: { title: "ZozoStaff by Ndithini", description: "From clock-in to payslip in one place.", type: "website" },
}

export default function StaffSiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${s.page} ${font.className}`}>
      <header className={s.bar}>
        <Link href="/zozostaff" className={s.brand}>zozo<span>staff</span></Link>
        <nav aria-label="Main navigation">
          <a className={s.hide} href="#try">Try it</a>
          <a className={s.hide} href="#day">What it does</a>
          <a className={s.hide} href="#pricing">Pricing</a>
          <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
          <ProductSwitcher current="staff" />
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className={s.footer}>
        <span>ZozoStaff by Ndithini</span>
        <Link href="/">ZozoApp</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href="mailto:hello@ndithini.com">hello@ndithini.com</a>
      </footer>
    </div>
  )
}
