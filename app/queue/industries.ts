// app/queue/industries.ts
//
// Example shops for the landing-page demos. Everything here is made up. Each industry
// carries its own wording and brand colours on purpose: on the real kiosk every shop
// sets its own button text and colours (Settings > Kiosk), so a clinic shouldn't have to
// say "Book a time" and a tyre centre doesn't want to say "Join the queue".
// The default wording matches DEFAULT_* in app/kiosk/[slug]/page.tsx.

export type IndustryId = "barber" | "beauty" | "clinic" | "workshop" | "vet" | "retail" | "events" | "restaurant" | "pharmacy" | "carwash" | "repair"

/** What the WhatsApp demo says for this kind of shop. Wording itself lives in ChatDemo.tsx. */
export type ChatData = {
  emoji: string
  /** First name of the example customer. */
  name: string
  /** The fully-booked day used in the "Day is full" chat. */
  day: string
  /** Exactly three. The first is the one the customer books. */
  menu: [Menu, Menu, Menu]
  /** Exactly four. The customer takes the third. */
  times: [string, string, string, string]
  ref: string
  ticket: string
  ahead: number
  waitMin: number
}
type Menu = { name: string; price: number; mins: number }

export type Industry = {
  id: IndustryId
  /** Short label for the picker. */
  label: string
  shop: string
  initial: string
  /** Kiosk wording, as a shop would set it. */
  choiceTitle: string
  bookTitle: string
  bookSub: string
  queueTitle: string
  queueSub: string
  serviceTitle: string
  /** Exactly four, so the service grid always lines up. */
  services: [string, string, string, string]
  picked: string
  customer: string
  phone: string
  ticket: string
  position: number
  waitMin: number
  chat: ChatData
  /** Brand colours. Omit to use the site's own navy and amber. */
  brand?: { main: string; mainDeep: string; accent: string; accentDeep: string; onAccent: string }
}

export const INDUSTRIES: Industry[] = [
  {
    id: "barber",
    label: "Barbershop",
    shop: "Mzansi Cuts Barbershop",
    initial: "T",
    choiceTitle: "How can we help you today?",
    bookTitle: "Book a time",
    bookSub: "Pick a date and time that works for you",
    queueTitle: "Join the queue",
    queueSub: "Walk in now and we’ll call you",
    serviceTitle: "What are you here for?",
    services: ["Haircut", "Beard trim", "Haircut + beard", "Kids cut"],
    picked: "Beard trim",
    customer: "Aiden K.",
    phone: "082 123 4567",
    ticket: "A016",
    position: 3,
    waitMin: 24,
    chat: {
      emoji: "💈",
      name: "Sipho",
      day: "Saturday",
      menu: [
        { name: "Haircut", price: 120, mins: 30 },
        { name: "Beard trim", price: 60, mins: 20 },
        { name: "Haircut + beard", price: 160, mins: 45 },
      ],
      times: ["09:00", "09:30", "10:30", "14:00"],
      ref: "K7Q2XM",
      ticket: "A014",
      ahead: 3,
      waitMin: 25,
    },
  },
  {
    id: "beauty",
    label: "Beauty & nails",
    shop: "Cape Town’s Beauty Studio",
    initial: "L",
    choiceTitle: "Welcome! What would you like to do?",
    bookTitle: "Book a treatment",
    bookSub: "Choose a day and time",
    queueTitle: "I’m a walk-in",
    queueSub: "Take a ticket and we’ll call you",
    serviceTitle: "Which treatment would you like?",
    services: ["Gel set", "Brow tint", "Manicure", "Lashes"],
    picked: "Gel set",
    customer: "Naledi P.",
    phone: "071 555 0142",
    ticket: "A012",
    position: 2,
    waitMin: 35,
    chat: {
      emoji: "💅",
      name: "Sisipho",
      day: "Saturday",
      menu: [
        { name: "Gel set", price: 280, mins: 60 },
        { name: "Brow tint", price: 90, mins: 20 },
        { name: "Manicure", price: 150, mins: 40 },
      ],
      times: ["09:00", "11:00", "13:30", "15:00"],
      ref: "P4N8RC",
      ticket: "A006",
      ahead: 2,
      waitMin: 40,
    },
    brand: { main: "#7a2e62", mainDeep: "#571f45", accent: "#f2b6cf", accentDeep: "#e58fb3", onAccent: "#3e1630" },
  },
  {
    id: "clinic",
    label: "Clinic",
    shop: "Ubuntu Family Clinic",
    initial: "U",
    choiceTitle: "How can we help you today?",
    bookTitle: "Book an appointment",
    bookSub: "Choose a day and time",
    queueTitle: "I’m a walk-in patient",
    queueSub: "Sign in and we’ll call your name",
    serviceTitle: "What is your visit for?",
    services: ["Consultation", "Blood pressure", "Vaccination", "Repeat script"],
    picked: "Vaccination",
    customer: "Mzonke R.",
    phone: "083 555 0188",
    ticket: "A031",
    position: 4,
    waitMin: 40,
    chat: {
      emoji: "🩺",
      name: "Mandla",
      day: "Friday",
      menu: [
        { name: "Consultation", price: 450, mins: 20 },
        { name: "Blood pressure check", price: 90, mins: 10 },
        { name: "Vaccination", price: 220, mins: 15 },
      ],
      times: ["08:30", "09:15", "10:45", "14:30"],
      ref: "T9W3HD",
      ticket: "A028",
      ahead: 4,
      waitMin: 45,
    },
    brand: { main: "#1f6f78", mainDeep: "#14505a", accent: "#bfe6e2", accentDeep: "#8fd0ca", onAccent: "#0e3a40" },
  },
  {
    id: "workshop",
    label: "Auto workshop",
    shop: "Mthembu Tyre & Auto",
    initial: "M",
    choiceTitle: "Dropping in or booked in?",
    bookTitle: "Book a service",
    bookSub: "Pick a day and drop-off time",
    queueTitle: "Drop in now",
    queueSub: "We’ll message you when we’re ready",
    serviceTitle: "What does your car need?",
    services: ["Tyre repair", "Wheel alignment", "Full service", "Battery check"],
    picked: "Tyre repair",
    customer: "Jaco V.",
    phone: "082 555 0173",
    ticket: "A009",
    position: 2,
    waitMin: 30,
    chat: {
      emoji: "🔧",
      name: "Jaco",
      day: "Friday",
      menu: [
        { name: "Tyre repair", price: 150, mins: 30 },
        { name: "Wheel alignment", price: 320, mins: 45 },
        { name: "Full service", price: 1850, mins: 120 },
      ],
      times: ["07:30", "08:30", "10:00", "13:00"],
      ref: "M2X7BL",
      ticket: "A011",
      ahead: 2,
      waitMin: 35,
    },
    brand: { main: "#2f3a45", mainDeep: "#1d252d", accent: "#f26b21", accentDeep: "#c94f10", onAccent: "#1d252d" },
  },
  {
    id: "vet",
    label: "Vet",
    shop: "Hillcrest Vet Clinic",
    initial: "H",
    choiceTitle: "Welcome! How can we help?",
    bookTitle: "Book a visit",
    bookSub: "Pick a day and time",
    queueTitle: "Same-day, no booking",
    queueSub: "Join the queue and we’ll call you in",
    serviceTitle: "What is your pet here for?",
    services: ["Check-up", "Vaccination", "Dental clean", "Sick pet"],
    picked: "Check-up",
    customer: "Riaan B.",
    phone: "084 555 0129",
    ticket: "A021",
    position: 3,
    waitMin: 30,
    chat: {
      emoji: "🐾",
      name: "Riaan",
      day: "Saturday",
      menu: [
        { name: "Check-up", price: 380, mins: 30 },
        { name: "Vaccination", price: 290, mins: 20 },
        { name: "Dental clean", price: 950, mins: 60 },
      ],
      times: ["08:00", "09:30", "11:00", "15:30"],
      ref: "V6J5QE",
      ticket: "Q019",
      ahead: 3,
      waitMin: 30,
    },
    brand: { main: "#2e6b3f", mainDeep: "#1f4a2b", accent: "#f2c14e", accentDeep: "#d9a02b", onAccent: "#2a1f05" },
  },
  {
    id: "retail",
    label: "Retail",
    shop: "Bree Street Boutique",
    initial: "B",
    choiceTitle: "Welcome! How can we help?",
    bookTitle: "Book a fitting",
    bookSub: "Choose a day and time",
    queueTitle: "Join the line",
    queueSub: "Take a ticket for collections and returns",
    serviceTitle: "What do you need today?",
    services: ["Click & collect", "Returns", "Personal styling", "Alterations"],
    picked: "Click & collect",
    customer: "Thandeka M.",
    phone: "072 555 0166",
    ticket: "A044",
    position: 3,
    waitMin: 12,
    chat: {
      emoji: "🛍️",
      name: "Thandeka",
      day: "Saturday",
      menu: [
        { name: "Personal styling", price: 150, mins: 40 },
        { name: "Alterations", price: 120, mins: 30 },
        { name: "Wardrobe consult", price: 350, mins: 60 },
      ],
      times: ["09:30", "11:00", "13:30", "15:00"],
      ref: "B3R8NF",
      ticket: "A041",
      ahead: 3,
      waitMin: 15,
    },
    brand: { main: "#3d3a8c", mainDeep: "#2a2866", accent: "#d7f25a", accentDeep: "#b9d63a", onAccent: "#1c2a00" },
  },
  {
    id: "events",
    label: "Events",
    shop: "Table Bay Events Hub",
    initial: "T",
    choiceTitle: "Welcome! What would you like to do?",
    bookTitle: "Book a session",
    bookSub: "Reserve a workshop or tour slot",
    queueTitle: "Check me in",
    queueSub: "Take a ticket for the registration desk",
    serviceTitle: "What are you here for?",
    services: ["Registration", "Ticket collection", "Workshop", "VIP lounge"],
    picked: "Ticket collection",
    customer: "Kagiso L.",
    phone: "083 555 0114",
    ticket: "A087",
    position: 5,
    waitMin: 10,
    chat: {
      emoji: "🎟️",
      name: "Kagiso",
      day: "Saturday",
      menu: [
        { name: "Workshop seat", price: 150, mins: 60 },
        { name: "Venue tour", price: 80, mins: 30 },
        { name: "VIP lounge", price: 300, mins: 120 },
      ],
      times: ["10:00", "11:30", "13:00", "15:30"],
      ref: "E5H2KD",
      ticket: "A083",
      ahead: 5,
      waitMin: 12,
    },
    brand: { main: "#0d5c8c", mainDeep: "#094363", accent: "#ffb703", accentDeep: "#e09f00", onAccent: "#2b1f00" },
  },
  {
    id: "restaurant",
    label: "Restaurant",
    shop: "Karoo Table Kitchen",
    initial: "K",
    choiceTitle: "Welcome! How can we seat you?",
    bookTitle: "Reserve a table",
    bookSub: "Choose a day and time",
    queueTitle: "Join the waiting list",
    queueSub: "Walk in and we’ll call your name when a table is free",
    serviceTitle: "How many are dining?",
    services: ["Table for 2", "Table for 4", "Large group (6+)", "Takeaway pickup"],
    picked: "Table for 4",
    customer: "Nomsa D.",
    phone: "082 555 0191",
    ticket: "A052",
    position: 4,
    waitMin: 20,
    chat: {
      emoji: "🍽️",
      name: "Mzonke",
      day: "Friday",
      menu: [
        { name: "Table for 2", price: 100, mins: 90 },
        { name: "Table for 4", price: 200, mins: 105 },
        { name: "Large group (6+)", price: 400, mins: 150 },
      ],
      times: ["12:00", "13:00", "18:30", "19:30"],
      ref: "R8K4WZ",
      ticket: "A049",
      ahead: 4,
      waitMin: 20,
    },
    brand: { main: "#3b2a20", mainDeep: "#26190f", accent: "#f2a541", accentDeep: "#d98a22", onAccent: "#2a1604" },
  },
  {
    id: "pharmacy",
    label: "Pharmacy",
    shop: "Sunrise Pharmacy",
    initial: "S",
    choiceTitle: "How can we help you today?",
    bookTitle: "Book a consultation",
    bookSub: "Choose a day and time",
    queueTitle: "Collect or ask a question",
    queueSub: "Take a ticket and we’ll call your name",
    serviceTitle: "What do you need?",
    services: ["Collect a script", "Flu vaccine", "Health check", "Ask the pharmacist"],
    picked: "Collect a script",
    customer: "Fatima S.",
    phone: "079 555 0137",
    ticket: "A064",
    position: 3,
    waitMin: 12,
    chat: {
      emoji: "💊",
      name: "Fatima",
      day: "Friday",
      menu: [
        { name: "Flu vaccine", price: 180, mins: 15 },
        { name: "Health check", price: 120, mins: 20 },
        { name: "Pharmacist consult", price: 150, mins: 20 },
      ],
      times: ["08:30", "10:00", "12:30", "16:00"],
      ref: "S2F6PY",
      ticket: "A061",
      ahead: 3,
      waitMin: 15,
    },
    brand: { main: "#b3261e", mainDeep: "#82190f", accent: "#ffd9d4", accentDeep: "#ffb3a9", onAccent: "#4a0f0a" },
  },
  {
    id: "carwash",
    label: "Car wash",
    shop: "Blue Bay Car Wash",
    initial: "B",
    choiceTitle: "Booked in or just pulling up?",
    bookTitle: "Book a wash",
    bookSub: "Pick a day and time",
    queueTitle: "Wash my car now",
    queueSub: "Join the line and we’ll call you",
    serviceTitle: "Which wash would you like?",
    services: ["Express wash", "Wash & vacuum", "Full valet", "Engine clean"],
    picked: "Wash & vacuum",
    customer: "Sbu N.",
    phone: "073 555 0152",
    ticket: "A027",
    position: 3,
    waitMin: 20,
    chat: {
      emoji: "🚗",
      name: "Sbu",
      day: "Saturday",
      menu: [
        { name: "Wash & vacuum", price: 130, mins: 30 },
        { name: "Express wash", price: 80, mins: 15 },
        { name: "Full valet", price: 650, mins: 150 },
      ],
      times: ["08:00", "09:00", "11:30", "14:30"],
      ref: "C4W9TN",
      ticket: "A024",
      ahead: 3,
      waitMin: 20,
    },
    brand: { main: "#0a4fa3", mainDeep: "#073873", accent: "#8fe3f2", accentDeep: "#63cfe3", onAccent: "#052b45" },
  },
  {
    id: "repair",
    label: "Phone repair",
    shop: "FixIt Mobile Repairs",
    initial: "F",
    choiceTitle: "How can we help with your device?",
    bookTitle: "Book a repair",
    bookSub: "Pick a day and drop-off time",
    queueTitle: "I’m here now",
    queueSub: "Take a ticket for drop-off or collection",
    serviceTitle: "What do you need?",
    services: ["Screen repair", "Battery swap", "Diagnostics", "Collect my device"],
    picked: "Screen repair",
    customer: "Yusuf A.",
    phone: "076 555 0108",
    ticket: "A035",
    position: 2,
    waitMin: 15,
    chat: {
      emoji: "📱",
      name: "Yusuf",
      day: "Friday",
      menu: [
        { name: "Screen repair", price: 900, mins: 60 },
        { name: "Battery swap", price: 450, mins: 30 },
        { name: "Diagnostics", price: 150, mins: 20 },
      ],
      times: ["09:00", "10:30", "12:00", "15:00"],
      ref: "F8R3KM",
      ticket: "A032",
      ahead: 2,
      waitMin: 15,
    },
    brand: { main: "#4b2e83", mainDeep: "#35205e", accent: "#7ee2a8", accentDeep: "#56c886", onAccent: "#0d3320" },
  },
]
