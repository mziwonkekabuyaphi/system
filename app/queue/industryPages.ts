// app/queue/industryPages.ts
//
// One entry per industry page (/queue/industries/<slug>): the page's words and which demos it shows.
// Shop names, services and colours for the demos stay in industries.ts.
// To move a demo to another industry, edit that industry's `sections` list (order = page order).
import type { IndustryId } from "./industries"

export type SectionId =
  | "whatsapp" | "templates" | "payments" | "ai" | "kiosk" | "printer"
  | "display" | "website" | "staff" | "locations" | "dashboard" | "setup"

export type IndustryPage = {
  id: IndustryId
  slug: string
  name: string
  /** One line, used on cards. */
  summary: string
  headline: string
  lead: string
  useCases: Array<[title: string, text: string]>
  sections: SectionId[]
}

export const INDUSTRY_PAGES: IndustryPage[] = [
  {
    id: "barber", slug: "barbershops", name: "Barbershops",
    summary: "Saturday slots on WhatsApp, walk-ins on a ticket, one list.",
    headline: "Keep the chairs full and the Saturday queue calm.",
    lead: "Bookings and walk-ins share one list, so nobody argues about who is next and your barbers keep cutting.",
    useCases: [
      ["Saturday rush", "Walk-ins take a ticket at the door and watch their place on the TV."],
      ["After-hours booking", "Customers pick a time on WhatsApp while the shop is closed."],
      ["Your own team", "Barbers check shifts and ask for swaps on WhatsApp."],
    ],
    sections: ["whatsapp", "kiosk", "printer", "display", "website", "staff", "dashboard", "setup"],
  },
  {
    id: "beauty", slug: "beauty-and-nails", name: "Beauty and nail studios",
    summary: "The right time for every treatment, with a deposit to hold it.",
    headline: "Book long treatments without losing the afternoon to no-shows.",
    lead: "Each treatment has its own length, and a deposit can hold the time before anyone sits down.",
    useCases: [
      ["Deposits", "Ask for payment up front on the treatments that take an hour or more."],
      ["Cancellations", "A waitlist offers the freed time to the next person."],
      ["Questions in the evening", "Your assistant answers prices and opening hours in the chat."],
    ],
    sections: ["whatsapp", "payments", "ai", "kiosk", "display", "dashboard", "setup"],
  },
  {
    id: "clinic", slug: "clinics", name: "Clinics and practices",
    summary: "Appointments from after-hours messages, and a quieter front desk.",
    headline: "Give patients a place in line before they reach your desk.",
    lead: "Patients book on WhatsApp or sign in at the door, and the waiting room can see who is next with phone numbers masked.",
    useCases: [
      ["Walk-in patients", "They sign in themselves, so reception is free for the phone."],
      ["Messages after hours", "Booking requests become appointments instead of missed calls."],
      ["More than one practice", "Each branch keeps its own queue, staff and hours."],
    ],
    sections: ["kiosk", "display", "whatsapp", "templates", "ai", "locations", "dashboard"],
  },
  {
    id: "workshop", slug: "auto-workshops", name: "Auto workshops",
    summary: "Keep drop-ins moving and tell drivers when you're ready.",
    headline: "Stop drivers asking “is it my turn yet?”",
    lead: "Drop-ins check in at the door, booked cars keep their times, and drivers get a WhatsApp so they can wait somewhere else.",
    useCases: [
      ["Drop-in repairs", "A driver takes a ticket and goes for coffee."],
      ["Booked services", "Drop-off times are set in advance, with a deposit if you want one."],
      ["The floor team", "Publish a rota and let mechanics swap shifts."],
    ],
    sections: ["kiosk", "templates", "whatsapp", "payments", "display", "staff", "dashboard", "setup"],
  },
  {
    id: "vet", slug: "vets", name: "Vets",
    summary: "Booked visits and same-day sick pets in one queue.",
    headline: "Fit sick pets in without upsetting the booked ones.",
    lead: "Owners book check-ups ahead, and same-day visitors join the queue at the door.",
    useCases: [
      ["Same-day visits", "Owners join the queue and can see their place."],
      ["Planned care", "Vaccinations and dental cleans are booked on WhatsApp."],
      ["Longer procedures", "A deposit holds the time you set aside."],
    ],
    sections: ["whatsapp", "kiosk", "printer", "display", "payments", "ai", "dashboard"],
  },
  {
    id: "retail", slug: "retail", name: "Retail stores",
    summary: "One line for collections, returns and fittings.",
    headline: "Serve collections, returns and fittings without a crowd at the till.",
    lead: "Shoppers take a ticket or book a fitting, then browse until they are called.",
    useCases: [
      ["Click and collect", "Shoppers check in and wait to be called."],
      ["Styling and fittings", "Customers book a time with your staff."],
      ["Several stores", "Every branch runs its own line under one business."],
    ],
    sections: ["kiosk", "printer", "display", "whatsapp", "locations", "staff", "dashboard", "setup"],
  },
  {
    id: "events", slug: "events", name: "Events and venues",
    summary: "Registration desks, workshops and tour slots without the line.",
    headline: "Move people through the registration desk.",
    lead: "Guests reserve a workshop or tour slot, or check in on arrival and take a ticket for the desk.",
    useCases: [
      ["Arrivals", "Guests check in at a tablet and get a printed ticket."],
      ["Limited slots", "Take payment when someone reserves a session or tour."],
      ["Updates", "Send approved WhatsApp messages to guests who opted in."],
    ],
    sections: ["kiosk", "printer", "display", "whatsapp", "templates", "payments", "dashboard"],
  },
  {
    id: "restaurant", slug: "restaurants", name: "Restaurants",
    summary: "Reservations and a walk-in waiting list together.",
    headline: "Take reservations and run the waiting list from one screen.",
    lead: "Diners book a table on WhatsApp or join the list at the door, and hear from you when it is ready.",
    useCases: [
      ["Busy evenings", "Walk-ins join the list instead of crowding the entrance."],
      ["Large groups", "Ask for a deposit before you hold the table."],
      ["Front of house", "Staff see their shifts and request swaps on WhatsApp."],
    ],
    sections: ["whatsapp", "payments", "kiosk", "display", "ai", "staff", "dashboard", "setup"],
  },
  {
    id: "pharmacy", slug: "pharmacies", name: "Pharmacies",
    summary: "Script collections and consultations in a fair order.",
    headline: "Shorten the line at the dispensary counter.",
    lead: "Customers take a ticket to collect or ask a question, and book consultations and vaccines ahead.",
    useCases: [
      ["Collections", "Customers sit down or shop until their number comes up."],
      ["Vaccines and health checks", "Booked on WhatsApp for a set time."],
      ["More than one branch", "Each pharmacy has its own queue and screen."],
    ],
    sections: ["kiosk", "printer", "display", "whatsapp", "templates", "locations", "dashboard"],
  },
  {
    id: "carwash", slug: "car-washes", name: "Car washes",
    summary: "Booked valets and drive-in washes in one line.",
    headline: "Keep the bays busy without cars piling up at the gate.",
    lead: "Drivers book a valet on WhatsApp or join the line when they arrive, and can wait somewhere more comfortable until it’s their turn.",
    useCases: [
      ["Weekend rush", "Drive-ins take a ticket and watch their place on the screen."],
      ["Full valets", "Longer jobs are booked for a set time, with a deposit if you want one."],
      ["The wash team", "Publish a rota and let staff ask for shift swaps on WhatsApp."],
    ],
    sections: ["kiosk", "printer", "display", "whatsapp", "payments", "staff", "dashboard", "setup"],
  },
  {
    id: "repair", slug: "phone-repairs", name: "Phone and device repairs",
    summary: "Drop-offs, collections and booked repairs in a fair order.",
    headline: "Clear the crowd at your repair counter.",
    lead: "Customers book a repair on WhatsApp or take a ticket at the door to drop off or collect, so the technician can keep working.",
    useCases: [
      ["Drop-off and collection", "Customers check in and are called in order."],
      ["Booked repairs", "A set time for screens and batteries, with a deposit to hold it."],
      ["Price questions", "Your assistant answers prices and opening hours in the chat."],
    ],
    sections: ["whatsapp", "payments", "ai", "kiosk", "printer", "display", "dashboard", "setup"],
  },
]

export const industryHref = (slug: string) => `/queue/industries/${slug}`
