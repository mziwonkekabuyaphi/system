// app/store/layout.tsx: the WhatsApp Online Store site (/store). Public, like /events.
import type { ReactNode } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { Figtree } from "next/font/google"
import { ProductSwitcher } from "@/components/marketing/ProductSwitcher"
import s from "./store.module.css"

const font = Figtree({ subsets: ["latin"], display: "swap" })

export const metadata: Metadata = {
  title: "WhatsApp Online Store: take orders on WhatsApp",
  description: "Your shop’s menu, orders, payments and delivery drivers on WhatsApp, with one live board for your team.",
}

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${s.page} ${font.className}`}>
      <header className={s.bar}>
        <Link href="/store" className={s.brand}>WhatsApp Online Store</Link>
        <nav aria-label="Main navigation">
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <ProductSwitcher current="store" />
          <a href="https://system-eta-azure.vercel.app/login">Sign in</a>
        </nav>
      </header>
      <main>{children}</main>
      <footer className={s.foot}>WhatsApp Online Store by Ndithini · <a href="mailto:hello@ndithini.com">hello@ndithini.com</a></footer>
    </div>
  )
}
