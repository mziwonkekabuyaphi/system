"use client"

// Scripted copy of the WhatsApp bot for a sample shop. Nothing is sent or saved.
// Wording follows lib/services/messages/*, profile.ts and whatsapp/utils/services-list.ts:
// if the real bot's wording changes, update it here too.

import { useEffect, useRef, useState } from "react"
import { PhoneFrame } from "../../PhoneFrame"
import s from "./tryBot.module.css"

const SHOP = "Mzansi Cuts"
const SERVICES = [
  { name: "Haircut", price: 150, min: 30 },
  { name: "Fade", price: 170, min: 45 },
  { name: "Beard trim", price: 80, min: 20 },
]
const DAYS = ["Today", "Tomorrow"]
const TIMES = ["10:00", "11:30", "14:00", "15:00", "16:30"]
const MENU = ["👤 My Profile", "📅 Book Now", "🚶 Join Queue", "📋 Check Status", "❌ Cancel Now"]
const CONFIRM = ["✅ Yes", "🕒 Other time", "❌ No"]
const TRY = ["Hi", "Haircut tomorrow 3pm", "How much is a beard trim?", "What time do you open?"]

type Msg = { me?: boolean; text: string; options?: string[] }
type Service = (typeof SERVICES)[number]
type Step = "" | "service" | "queueService" | "day" | "time" | "confirm" | "name"

export function TryBot() {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [draft, setDraft] = useState("")
  const [step, setStep] = useState<Step>("")
  const [pick, setPick] = useState<{ service?: Service; day?: string; time?: string }>({})
  const [booking, setBooking] = useState<{ service: string; when: string } | null>(null)
  const [queued, setQueued] = useState<string | null>(null)
  const [name, setName] = useState("")
  const scroll = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight })
  }, [msgs])

  function send(raw: string) {
    const text = raw.trim()
    if (!text) return
    const t = text.toLowerCase()
    const out: Msg[] = [{ me: true, text }]
    const say = (reply: string, options?: string[]) => out.push({ text: reply, options })
    const menu = () => say("What would you like to do?", MENU)

    const service = SERVICES.find((x) => t.includes(x.name.toLowerCase()))
    const day = DAYS.find((d) => t.includes(d.toLowerCase()))
    const typed = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b/)
    let time: string | undefined
    if (typed) {
      let h = Number(typed[1] ?? typed[4])
      if (typed[3] === "pm" && h < 12) h += 12
      time = TIMES.find((x) => x === `${String(h).padStart(2, "0")}:${typed[2] ?? typed[5] ?? "00"}`)
    }

    const askService = (next: Step) => {
      setStep(next)
      say("Here's what we offer 💈", SERVICES.map((x) => x.name))
    }
    const askDay = () => {
      setStep("day")
      say("Which day suits you?", DAYS)
    }
    const askTime = () => {
      setStep("time")
      say("Here are the open times:", TIMES)
    }
    const confirm = (x: Service, d: string, at: string) => {
      setPick({ service: x, day: d, time: at })
      setStep("confirm")
      say(
        `Just to confirm ✅\n\n*Service:* ${x.name}\n*Price:* R${x.price}\n*When:* ${d}, at ${at}\n*Duration:* ${x.min} min\n\nTap *Yes* to confirm, or *Other time* to pick a different one.`,
        CONFIRM,
      )
    }
    const startBooking = (x?: Service, d?: string, at?: string) => {
      if (booking) {
        say(`You already have a booking: ${booking.service}, ${booking.when}. Cancel it first to book again.`, MENU)
      } else if (x && d && at) confirm(x, d, at)
      else {
        setPick({ service: x, day: d })
        if (!x) askService("service")
        else if (!d) askDay()
        else askTime()
      }
    }

    if (/^(menu|start)\b/.test(t)) {
      setStep("")
      menu()
    } else if (step === "name") {
      setName(text)
      setStep("")
      say(`Thanks, ${text}! See you then 👋`)
    } else if (/^(hi|hello|hey|molo|sawubona)\b/.test(t)) {
      setStep("")
      const hour = new Date().getHours()
      const greet = hour < 12 ? "Good morning," : hour < 17 ? "Good afternoon," : "Good evening,"
      say(`${greet} ${name || "there"}! 👋\n\nWelcome to *${SHOP}*. I can help you book an appointment or join the walk-in queue.`)
      menu()
    } else if (/how much|price|cost/.test(t)) {
      say((service ? [service] : SERVICES).map((x) => `${x.name}: *R${x.price}* (${x.min} min)`).join("\n"))
    } else if (/open|close|hours/.test(t)) {
      say("We're open *Monday to Saturday, 08:00 to 18:00*. Closed Sunday.")
    } else if (/where|address/.test(t)) {
      say("You'll find us at *12 Main Road, Cape Town*.")
    } else if (t.includes("cancel") || (step === "confirm" && /\bno\b/.test(t))) {
      if (step === "confirm") say("No problem, nothing was booked.", MENU)
      else if (booking || queued) {
        setBooking(null)
        setQueued(null)
        say("Done, that's cancelled. 👍", MENU)
      } else say("You have nothing to cancel.", MENU)
      setStep("")
    } else if (/status|profile/.test(t)) {
      setStep("")
      say(
        [
          booking ? `📅 *Booking:* ${booking.when}\n   ${booking.service}\n   Ref: ZQ-4821` : "📅 *Booking:* none upcoming",
          queued ? `🎟️ *Queue:* ticket Q014\n   ${queued}\n   Position: 3\n   Estimated wait: ~20 min` : "🎟️ *Queue:* not in the queue",
        ].join("\n\n"),
      )
    } else if (step === "confirm" && /yes/.test(t)) {
      const when = `${pick.day} at ${pick.time}`
      setBooking({ service: pick.service!.name, when })
      setStep(name ? "" : "name")
      say(
        `You're booked${name ? `, ${name}` : ""}! 🎉\n\n*${pick.service!.name}* on ${when}\nTicket: *B0012*\nReference: *ZQ-4821*\n\n` +
          (name ? "See you then!" : "One more thing — what name should we book this under?"),
      )
    } else if (step === "confirm" && t.includes("other")) {
      askTime()
    } else if (step === "queueService" && service) {
      setStep("")
      setQueued(service.name)
      say(`You're in the queue for *${service.name}* 🚶\n\n*Position:* 3\nEstimated wait: about 20 min\n\nWe'll message you the moment we're ready for you. Reply *menu* any time to see other options.`)
    } else if (t.includes("queue")) {
      if (queued) say("You're already in the queue. 👍 Tap *Check Status* to see your position.", MENU)
      else askService("queueService")
    } else if (step === "service" && service) {
      startBooking(service, day ?? pick.day, time)
    } else if (step === "day" && day) {
      startBooking(pick.service, day, time)
    } else if (step === "time" && time) {
      confirm(pick.service!, pick.day!, time)
    } else if (t.includes("book") || service) {
      startBooking(service, day, time)
    } else {
      menu()
    }

    setMsgs((m) => [...m, ...out])
    setDraft("")
  }

  const restart = () => {
    setMsgs([])
    setStep("")
    setBooking(null)
    setQueued(null)
    setName("")
  }

  return (
    <div className={s.wrap}>
      <PhoneFrame title={SHOP} initial="M">
        <div className={s.chat} ref={scroll} role="log" aria-live="polite">
          {msgs.length === 0 && <span className={s.hint}>Say Hi to start, like a customer would.</span>}
          {msgs.map((m, i) => (
            <div key={i} className={`${s.bubble} ${m.me ? s.me : s.bot}`}>
              {m.text.split("*").map((part, j) => (j % 2 ? <b key={j}>{part}</b> : part))}
              {m.options && i === msgs.length - 1 && (
                <div className={s.options}>
                  {m.options.map((o) => (
                    <button key={o} type="button" onClick={() => send(o)}>{o}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className={s.inputRow}>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send(draft)}
            placeholder="Type a message"
            aria-label="Type a message"
          />
          <button type="button" onClick={() => send(draft)}>Send</button>
        </div>
      </PhoneFrame>

      <div className={s.side}>
        <h2>Things to try</h2>
        {TRY.map((q) => (
          <button key={q} type="button" onClick={() => send(q)}>{q}</button>
        ))}
        <button type="button" className={s.restart} onClick={restart}>Start over</button>
        <p>This is a scripted sample shop. Nothing is sent or booked. On a real shop, typed bookings and questions need AI switched on.</p>
      </div>
    </div>
  )
}
