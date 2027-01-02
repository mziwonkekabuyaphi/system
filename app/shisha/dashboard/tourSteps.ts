import type { TourStep } from "../../queue/dashboard/DemoTour"
import type { DemoTab } from "./DemoSidebar"

export const SHISHA_TOUR_STEPS: TourStep<DemoTab>[] = [
  { tab: "shishaCounter", title: "Counter", text: "Pick a flavour and hookah, take payment and start the session. Live sessions sit alongside with Refill, Pause and End.", tryThis: "Start a new session." },
  { tab: "shishaFloor", title: "Floor POS", text: "The waiter’s phone screen. Orders and refills go to the counter, where someone approves them.", tryThis: "Place an order, then look for it on the Counter." },
  { tab: "shishaSessions", title: "Sessions", text: "Every running session in one list, so you can see which tables need attention.", tryThis: "End a session." },
  { tab: "shishaHistory", title: "History and close-out", text: "Look back at past sessions, then close the day by comparing the cash you expect with the cash you counted.", tryThis: "Open the end of day view." },
  { tab: "inbox", title: "WhatsApp Inbox", text: "Customer chats in one place. The bot handles routine messages and you can step in when a person is needed.", tryThis: "Open a conversation." },
  { tab: "staff", title: "Workforce", text: "Manage your team and give each person a PIN for clocking in.", tryThis: "Open a staff member." },
  { tab: "analytics", title: "Analytics", text: "See how the lounge is doing, including today’s sessions from the Counter.", tryThis: "Look at today’s figures." },
  { tab: "settings", title: "Settings", text: "Set up your flavours, hookahs and stations to match your lounge.", tryThis: "Open the shisha settings." },
]
