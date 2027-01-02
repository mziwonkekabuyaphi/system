// Lounge has no price of its own: it comes with ZozoShisha Plus and higher. Old links land on Shisha pricing.
import { redirect } from "next/navigation"

export default function LoungePricing() {
  redirect("/shisha/pricing")
}
