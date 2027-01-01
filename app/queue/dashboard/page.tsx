// app/queue/dashboard/page.tsx: public, interactive demo. Sample data only.
import type { Metadata } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { LiveDemo } from "./LiveDemo"

export const metadata: Metadata = {
  title: "Live demo | ZozoQueue",
  description: "Try the ZozoQueue dashboard with sample data: live queue, appointments and till.",
}

// Same two fonts as the real admin (app/admin/layout.tsx).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" })

export default function Page() {
  return (
    <div className={`${inter.variable} ${spaceGrotesk.variable} [font-family:var(--font-inter)]`}>
      <LiveDemo />
    </div>
  )
}
