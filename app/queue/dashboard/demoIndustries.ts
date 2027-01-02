// app/queue/dashboard/demoIndustries.ts
//
// Sample data packs for the public live dashboard (/queue/dashboard).
// Same screens for every industry; only names, services and job titles change.

import { setDemoStaffTitles } from "./staff/demoActions"
import { setDemoSettingsShop } from "./settings/demoActions"
import { resetDemoBookings } from "./appointments/demoActions"
import { resetDemoQueue } from "./queue/demoActions"
import { resetDemoTill } from "./till/demoActions"
import { resetDemoProducts } from "./products/demoActions"
import { resetDemoInbox } from "./inbox/demoActions"
import { resetDemoBilling } from "./billing/demoActions"
import { setDemoServices, type DemoServiceSeed } from "./services"

export type DemoIndustryId = "barber" | "beauty" | "clinic" | "workshop" | "retail"

export type DemoIndustryPack = {
  id: DemoIndustryId
  /** Picker label */
  label: string
  /** One line under the label */
  blurb: string
  emoji: string
  shopName: string
  slug: string
  email: string
  services: DemoServiceSeed[]
  /** Job titles for Sipho, Thandi, Lwazi in that order */
  staffTitles: [string, string, string]
}

export const DEMO_INDUSTRIES: DemoIndustryPack[] = [
  {
    id: "barber",
    label: "Barbershop",
    blurb: "Cuts, beards and walk-ins",
    emoji: "💈",
    shopName: "Mzido’s Barbershop",
    slug: "mzidos-barbershop",
    email: "hello@mzidos-barbershop.example",
    staffTitles: ["Barber", "Stylist", "Barber"],
    services: [
      ["cut", "Haircut", 120, 30],
      ["beard", "Beard trim", 70, 15],
      ["braids", "Braids", 350, 120],
      ["gel", "Gel set", 220, 60],
      ["combo", "Haircut + beard", 180, 45],
      ["kids", "Kids cut", 90, 25],
    ],
  },
  {
    id: "beauty",
    label: "Beauty & nails",
    blurb: "Treatments, gel and lashes",
    emoji: "💅",
    shopName: "Cape Glow Studio",
    slug: "cape-glow-studio",
    email: "hello@cape-glow.example",
    staffTitles: ["Nail tech", "Therapist", "Lash tech"],
    services: [
      ["gel", "Gel set", 280, 60],
      ["manicure", "Manicure", 150, 40],
      ["brow", "Brow tint", 90, 20],
      ["lashes", "Classic lashes", 450, 90],
      ["facial", "Express facial", 320, 45],
      ["pedicure", "Pedicure", 180, 50],
    ],
  },
  {
    id: "clinic",
    label: "Clinic",
    blurb: "Consults, scripts and walk-ins",
    emoji: "🩺",
    shopName: "Ubuntu Family Clinic",
    slug: "ubuntu-family-clinic",
    email: "hello@ubuntu-clinic.example",
    staffTitles: ["Nurse", "Reception", "Doctor"],
    services: [
      ["consult", "Consultation", 450, 20],
      ["bp", "Blood pressure check", 90, 10],
      ["vax", "Vaccination", 220, 15],
      ["script", "Repeat script", 150, 10],
      ["wound", "Wound care", 280, 25],
      ["flu", "Flu shot", 180, 10],
    ],
  },
  {
    id: "workshop",
    label: "Auto workshop",
    blurb: "Drop-ins, services and bays",
    emoji: "🔧",
    shopName: "Cape Auto Works",
    slug: "cape-auto-works",
    email: "hello@cape-auto.example",
    staffTitles: ["Mechanic", "Service advisor", "Technician"],
    services: [
      ["service", "Full service", 1200, 120],
      ["oil", "Oil change", 450, 30],
      ["tyres", "Tyre fitment", 200, 25],
      ["brakes", "Brake inspection", 350, 40],
      ["diag", "Diagnostic", 550, 45],
      ["battery", "Battery test", 150, 15],
    ],
  },
  {
    id: "retail",
    label: "Retail",
    blurb: "Collections, returns and fittings",
    emoji: "🛍️",
    shopName: "Harbour Outfitters",
    slug: "harbour-outfitters",
    email: "hello@harbour-outfitters.example",
    staffTitles: ["Sales associate", "Fitter", "Floor lead"],
    services: [
      ["collect", "Click & collect", 0, 10],
      ["return", "Return / exchange", 0, 15],
      ["fitting", "Personal fitting", 0, 30],
      ["alter", "Alterations drop-off", 80, 10],
      ["style", "Style consult", 250, 45],
      ["gift", "Gift wrap", 40, 10],
    ],
  },
]

const STORAGE_KEY = "zozoq.demo.industry"

export function getStoredIndustryId(): DemoIndustryId | null {
  if (typeof window === "undefined") return null
  try {
    const v = sessionStorage.getItem(STORAGE_KEY)
    if (DEMO_INDUSTRIES.some((i) => i.id === v)) return v as DemoIndustryId
  } catch {}
  return null
}

export function storeIndustryId(id: DemoIndustryId | null) {
  if (typeof window === "undefined") return
  try {
    if (id) sessionStorage.setItem(STORAGE_KEY, id)
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {}
}

export function packFor(id: DemoIndustryId): DemoIndustryPack {
  return DEMO_INDUSTRIES.find((i) => i.id === id) ?? DEMO_INDUSTRIES[0]
}

/** Swap every demo seed so the dashboard matches this industry. */
export function applyDemoIndustry(id: DemoIndustryId) {
  const pack = packFor(id)
  setDemoServices(pack.services)
  setDemoStaffTitles([...pack.staffTitles])
  setDemoSettingsShop({ name: pack.shopName, email: pack.email })
  resetDemoBookings()
  resetDemoQueue()
  resetDemoTill()
  resetDemoProducts()
  resetDemoInbox()
  resetDemoBilling()
  storeIndustryId(id)
  return pack
}

export function readIndustryFromUrl(): DemoIndustryId | null {
  if (typeof window === "undefined") return null
  try {
    const v = new URLSearchParams(window.location.search).get("industry")
    if (DEMO_INDUSTRIES.some((i) => i.id === v)) return v as DemoIndustryId
  } catch {}
  return null
}
