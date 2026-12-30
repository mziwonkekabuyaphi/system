import { getSupabaseServerClient } from "@/lib/supabase/admin"
import { ShiftDial } from "./ShiftDial"
import { PriceSlider } from "./PriceSlider"
import { HeroShowcase } from "./HeroShowcase"
import { LiveShiftDemo } from "./LiveShiftDemo"
import s from "./zozostaff.module.css"

export const revalidate = 3600
const START_MAIL = "mailto:hello@ndithini.com?subject=Switch%20on%20ZozoStaff"

// Same platform rate the invoices use. null if it can't be read, so we never show a made-up price.
async function staffFee(): Promise<number | null> {
  const db = getSupabaseServerClient()
  if (!db) return null
  const { data } = await db.from("staff_billing_rates").select("fee_per_staff")
    .is("tenant_id", null).eq("module_key", "staff").eq("is_active", true).maybeSingle()
  return data ? Number(data.fee_per_staff) : null
}

const DAY = [
  ["They arrive", "Clock in with a PIN", "A six-digit PIN on your tablet. Lock clocking to paired devices so nobody signs in from the taxi."],
  ["Plans change", "Swap shifts on WhatsApp", "With WhatsApp connected, staff ask a colleague to swap and a manager approves it in the same chat."],
  ["Someone forgets", "Fix timesheets with a trail", "Missed and unusually long shifts are flagged. Every correction needs a reason and is recorded."],
  ["They need a day", "Leave that keeps count", "Requests can’t overlap or exceed the balance. Starts at 15 annual, 30 sick per 3 years and 3 family days, for a 5-day week."],
  ["Month end", "Run payroll and send payslips", "Overtime, Sundays, public holidays, bonuses and advances, with PAYE and UIF. Staff see their own payslips."],
] as const

export default async function ZozoStaffPage() {
  const fee = await staffFee()
  return (
    <>
      <section className={s.hero}>
        <div>
          <h1>Every hour worked, paid right.</h1>
          <p>ZozoStaff runs your team from the first clock-in to the payslip, so month end isn’t a night with a calculator.</p>
          <a className={s.cta} href={START_MAIL}>Get ZozoStaff</a>
        </div>
        <ShiftDial />
      </section>

      <HeroShowcase />
      <LiveShiftDemo />

      <section id="day" className={s.day}>
        <h2>From the first shift to payday</h2>
        <ol>
          {DAY.map(([when, title, text]) => (
            <li key={title}><span>{when}</span><h3>{title}</h3><p>{text}</p></li>
          ))}
        </ol>
      </section>

      <section id="pricing" className={s.pricing}>
        <h2>{fee ? `R${fee} per person, per month` : "Priced per person, per month"}</h2>
        <p>For ZozoStaff on its own. Some ZozoApp plans, such as Queue and Lounge, already include staff.</p>
        {fee ? <PriceSlider fee={fee} /> : null}
        <a className={s.cta} href={START_MAIL}>Get ZozoStaff</a>
      </section>
    </>
  )
}
