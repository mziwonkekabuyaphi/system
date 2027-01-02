// Sample WhatsApp conversations for the Shisha demo's Inbox (the screen is shared with the queue demo).
import { chat } from "../../queue/dashboard/inbox/demoActions"

export const shishaChats = () => [
  chat(1, "Thandi N.", "handoff", [
    ["incoming", "Can we book the VIP booth for a birthday, 8 people?", 9],
    ["outgoing", "Let me get someone from the lounge to help with that.", 8],
    ["incoming", "Thanks!", 3],
  ]),
  chat(2, "Kabelo M.", "active", [
    ["incoming", "How much is a double apple?", 52],
    ["outgoing", "Double apple is R180. A coal refill is R40.", 51],
    ["incoming", "Cool, coming through at 8", 50],
  ]),
  chat(3, "Ayesha P.", "active", [
    ["incoming", "Do you have watermelon mint tonight?", 300],
    ["outgoing", "We do. Watermelon mint is R190.", 299],
  ]),
  chat(4, "Sizwe K.", "resolved", [
    ["incoming", "Great night, thank you", 2900],
    ["outgoing", "Glad you enjoyed it. See you again!", 2890],
  ]),
]
