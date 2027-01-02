// app/queue/PlanCards.tsx
//
// The three plan cards, shared by the landing page and /pricing so the two
// can never drift apart. Everything numeric or feature-related comes from the
// database via getPublicPricing(); only the one-line taglines are written by
// hand here, because they're marketing voice, not data.
//
// Each plan lists only what it ADDS on top of the cheaper plan, under an
// "Everything in <previous plan>" line -- computed from plan_modules.
//
// Layout and colours live in planCards.module.css (the green website look).
// Pass showCtas to add a sign-up button at the bottom of each card.

import { Check, ArrowUpRight } from "lucide-react"
import styles from "./planCards.module.css"
import { money, planMeterLine, type PublicPlan } from "@/lib/services/pricing"

const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup"

const TAGLINES: Record<string, string> = {
  free: "Try it on real customers, no card needed",
  solo: "For one person who takes bookings on WhatsApp",
  growth: "For a shop that’s outgrown “just trying it out”",
  business: "Your whole team, under your own name",
}

/**
 * Features that belong to a plan but are not (yet) modules in the database, so they can't come from
 * plan_modules. Shown after that plan's database features. If you later add them as modules, delete the
 * matching line here (a name that already appears in the plan's features is skipped).
 */
const PLAN_EXTRAS: Record<string, string[]> = {
  business: ["Point of sale (Till) for services and products", "Card payments and deposits", "Your own domain", "Your own AI (Claude or OpenAI key)"],
}

/** The middle plan gets the highlighted (dark green) card. */
const FEATURED_PLAN_KEY = "growth"

export function PlanCards({ plans, showCtas = false }: { plans: PublicPlan[]; showCtas?: boolean }) {
  return (
    <div className={styles.plans}>
      {plans.map((plan, index) => {
        const previous = index > 0 ? plans[index - 1] : null
        const tagline = TAGLINES[plan.key]
        const extras = (PLAN_EXTRAS[plan.key] ?? []).filter(
          (name) => !plan.features.some((f) => f.name.toLowerCase() === name.toLowerCase()),
        )
        const features = [
          ...(previous ? [`Everything in ${previous.name}`] : []),
          ...plan.newFeatures.map((f) => f.name),
          ...extras,
        ]
        return (
          <article key={plan.key} className={plan.key === FEATURED_PLAN_KEY ? `${styles.plan} ${styles.featured}` : styles.plan}>
            <p className={styles.name}>{plan.name}</p>
            <p className={styles.price}>
              {money(plan.priceCents, plan.currency)}
              {plan.priceCents > 0 && <span className={styles.unit}>/month</span>}
            </p>
            <p className={styles.meter}>{planMeterLine(plan)}</p>
            {tagline && <h3 className={styles.tagline}>{tagline}</h3>}
            <ul className={styles.features}>
              {features.map((name) => (
                <li key={name}>
                  <span className={styles.tick} aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span>{name}</span>
                </li>
              ))}
            </ul>
            {showCtas && (
              <a className={styles.cta} href={SIGN_UP_URL}>
                {plan.priceCents === 0 ? "Get started free" : `Start with ${plan.name}`}
                <ArrowUpRight size={15} />
              </a>
            )}
          </article>
        )
      })}
    </div>
  )
}
