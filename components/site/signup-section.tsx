// components/site/signup-section.tsx
//
// The "Join our list" section every landing page can have: a heading, a line of intro, and the sign-up form (see ./SignupForm).
// Same rules as shared-sections.tsx: text rendered through React (escaped); a section the owner hasn't switched on draws nothing.

import { MessageCircle } from "lucide-react"

import type { PublishedSite } from "@/lib/site/load-site"
import { onColor } from "./parts"
import type { Palette } from "./shared-sections"
import { SignupForm } from "./SignupForm"

export function SignupSection({ site, p, accent, display, dark = false, preview = false, heading = "Stay in the loop" }: {
  site: PublishedSite
  p: Palette
  accent: string
  display: string
  dark?: boolean
  preview?: boolean
  heading?: string
}) {
  const c = site.content
  if (!c.show.newsletter) return null
  return (
    <section className="mt-14 grid scroll-mt-24 gap-4 lg:mt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" id="signup" aria-labelledby="signup-h">
      <div className="flex flex-col justify-between gap-8 rounded-3xl p-7 text-white sm:p-9" style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${accent} 65%, transparent), transparent 65%), color-mix(in srgb, ${accent} 24%, #0e1211)` }}>
        <h2 id="signup-h" className={`${display} text-3xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-5xl`}>{heading}</h2>
        <MessageCircle size={56} strokeWidth={1.5} className="self-end text-white/60" aria-hidden="true" />
      </div>
      <SignupForm
        slug={site.slug}
        shopName={site.name}
        intro={c.signup.intro || `Get news and offers from ${site.name} on WhatsApp.`}
        buttonLabel={c.signup.buttonLabel || "Join the list"}
        p={p}
        accent={accent}
        accentInk={onColor(accent)}
        dark={dark}
        preview={preview}
      />
    </section>
  )
}
