// components/site/signup-section.tsx
//
// The "Join our list" section every landing page can have: a heading, a line of intro, and the sign-up form (see ./SignupForm).
// Same rules as shared-sections.tsx: text rendered through React (escaped); a section the owner hasn't switched on draws nothing.

import type { PublishedSite } from "@/lib/site/load-site"
import { onColor } from "./parts"
import { SectionHeading, type Palette } from "./shared-sections"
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
    <section className="mt-14 scroll-mt-6" id="signup" aria-labelledby="signup-h">
      <SectionHeading id="signup-h" p={p} display={display}>{heading}</SectionHeading>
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
