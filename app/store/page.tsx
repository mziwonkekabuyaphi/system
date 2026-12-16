// app/store/page.tsx: overview and pricing. Prices come from the billing tables, with the current values as fallback.
import { getSupabaseServerClient } from "@/lib/supabase/admin"
import s from "./store.module.css"

export const revalidate = 3600

const GET = "mailto:hello@ndithini.com?subject=Switch%20on%20WhatsApp%20Online%20Store"

type Plan = { name: string; fee: number; orders: number; extra: number; staff: number; addons: string[] }

const FALLBACK: Plan[] = [
  { name: "Standard", fee: 199, orders: 200, extra: 1, staff: 0, addons: [] },
  { name: "Plus", fee: 499, orders: 800, extra: 0.75, staff: 5, addons: [] },
  { name: "Pro", fee: 999, orders: 2500, extra: 0.5, staff: 10, addons: ["stock_take", "barcode_labels"] },
]

async function getPlans(): Promise<Plan[]> {
  try {
    const db = getSupabaseServerClient()
    if (!db) return FALLBACK
    const [rate, plans] = await Promise.all([
      db.from("order_billing_rates").select("monthly_fee, included_orders, per_order_fee").is("tenant_id", null).eq("is_active", true).limit(1).maybeSingle(),
      db.from("product_plans").select("name, monthly_fee, included_units, per_unit_fee, included_staff, included_addons").eq("module_key", "orders").eq("is_active", true).order("sort_order"),
    ])
    if (rate.error || !rate.data || plans.error) return FALLBACK
    const r = rate.data as any
    return [
      { name: "Standard", fee: Number(r.monthly_fee), orders: r.included_orders, extra: Number(r.per_order_fee), staff: 0, addons: [] },
      ...(plans.data ?? []).map((p: any) => ({ name: p.name, fee: Number(p.monthly_fee), orders: p.included_units, extra: Number(p.per_unit_fee), staff: p.included_staff, addons: p.included_addons ?? [] })),
    ]
  } catch {
    return FALLBACK
  }
}

const rand = (n: number) => `R${Number.isInteger(n) ? n.toLocaleString("en-ZA") : n.toFixed(2)}`

const STEPS = [
  ["Load your menu", "Add products, prices and photos, then choose collection, delivery or dine-in."],
  ["Customers order on WhatsApp", "They pick items and pay by cash, card or wallet. No app to download."],
  ["Your team works the board", "New orders land on one screen. Status updates go back to the customer on WhatsApp."],
  ["Drivers deliver", "Offer a job to all on-duty drivers, or assign it yourself. Drivers accept on WhatsApp."],
]

const FEATURES = [
  ["Scheduled orders", "Customers can order now for later, with the notice period you set."],
  ["Customer wallet", "Regulars pay from a balance, under the name you give it."],
  ["Saved delivery address", "Returning customers can reuse their last address."],
  ["Your rules", "Set minimum and maximum order values, prep times and auto-accept."],
  ["Several vendors", "One order can be split between the vendors who make it."],
  ["Stock and labels", "Stock takes and barcode labels, as add-ons or included on Pro."],
]

export default async function StorePage() {
  const plans = await getPlans()
  return (
    <>
      <section className={s.hero}>
        <div>
          <h1>Your shop, open inside WhatsApp</h1>
          <p>Customers order where they already chat. You see every order, payment and delivery on one board.</p>
          <a className={s.btn} href={GET}>Get your online store</a>
        </div>
        <div className={s.chat} aria-label="Example WhatsApp order">
          <p className={s.them}>Hi, I’d like to order</p>
          <p>Here’s our menu. What can we get you?</p>
          <p className={s.them}>2 chicken wraps, delivery please</p>
          <div className={s.slip}>
            <b>Order #1042</b>
            <span>2 × Chicken wrap<em>R130</em></span>
            <span>Delivery<em>R20</em></span>
            <span><strong>Total</strong><em>R150</em></span>
          </div>
          <p>Your order is being prepared 👨‍🍳</p>
        </div>
      </section>

      <section id="how" className={s.sec}>
        <h2>From message to doorstep</h2>
        <ol className={s.steps}>{STEPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol>
      </section>

      <section className={s.sec}>
        <h2>Built for busy counters</h2>
        <div className={s.grid}>{FEATURES.map(([t, d]) => <div key={t}><h3>{t}</h3><p>{d}</p></div>)}</div>
      </section>

      <section id="pricing" className={s.sec}>
        <h2>Pricing</h2>
        <div className={s.plans}>
          {plans.map((p) => (
            <article key={p.name}>
              <h3>{p.name}</h3>
              <div className={s.price}>{rand(p.fee)}<small> / month</small></div>
              <p>{p.orders.toLocaleString("en-ZA")} orders included, then {rand(p.extra)} each.</p>
              <p>{p.staff > 0 ? `${p.staff} staff included.` : "Staff billed per person."}</p>
              <p>{p.addons.includes("stock_take") ? "Stock take and barcode labels included." : "Stock take and barcode labels are add-ons."}</p>
              <a className={s.btn} href={GET}>Choose {p.name}</a>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}
