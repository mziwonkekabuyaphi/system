// app/shisha/dashboard/page.tsx: public demo. Sample data only.
import type { Metadata } from "next"
import { Inter, Space_Grotesk } from "next/font/google"
import { LiveDemo } from "./LiveDemo"

export const metadata: Metadata = {
  title: "Live demo",
  description: "Try the ZozoShisha dashboard with sample data.",
}

// Same two fonts as the real admin (app/admin/layout.tsx).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" })

export default function Page() {
  return (
    <div className={`${inter.variable} ${spaceGrotesk.variable} [font-family:var(--font-inter)]`}>
      {/* Font Awesome, for the WhatsApp icon (same file the real admin loads). */}
      <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" precedence="default" />
      <LiveDemo />
    </div>
  )
}
