// app/queue/integrations/page.tsx
//
// The accounts a shop can connect to ZozoQueue. Keep in step with app/queue/docs/{whatsapp,ai,payments},
// lib/sms/providers.ts and lib/payments/providers.

import type { Metadata } from "next"
import { ArrowUpRight, Check, CreditCard, MessageCircle, MessageSquareText, Sparkles } from "lucide-react"
import "../../auth/theme.css"
import styles from "../demo.module.css"
import own from "./integrations.module.css"
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter"

export const metadata: Metadata = {
  title: "ZozoQueue integrations — WhatsApp, AI, card payments and SMS",
  description: "Connect your own WhatsApp number through Meta, your own Claude or OpenAI key, your card payment provider and your SMS account.",
}

const INTEGRATIONS = [
  {
    id: "whatsapp",
    Icon: MessageCircle,
    name: "WhatsApp by Meta",
    summary: "Your own number for bookings and the queue.",
    plan: "Solo, Growth and Business",
    text: "Customers book and join the queue by messaging your business on WhatsApp. You connect your number by signing in on Meta’s own pop-up, so we never see your Facebook password.",
    providers: ["Meta WhatsApp Business"],
    need: ["A Meta (Facebook) login", "A number that isn’t already used in the WhatsApp or WhatsApp Business app", "A payment method added in WhatsApp Manager"],
    steps: ["Open Settings, then WhatsApp messages", "Press Connect WhatsApp and sign in with Meta", "Choose or add your number. Meta approves your automatic messages before they can be sent"],
    pay: "Meta bills you directly for WhatsApp messages.",
    link: { href: "/queue/docs/whatsapp", label: "WhatsApp setup guide" },
  },
  {
    id: "ai",
    Icon: Sparkles,
    name: "AI model",
    summary: "Your own Claude or OpenAI key.",
    plan: "Business",
    text: "The AI lets customers write the way they talk. It works out what they want, answers questions such as opening hours and turns “haircut Saturday morning” into a booking request.",
    providers: ["Claude (Anthropic)", "OpenAI"],
    need: ["Your WhatsApp number connected first", "An API key from Anthropic or OpenAI"],
    steps: ["Open the AI card on the WhatsApp messages page in Settings", "Choose your provider and model, then paste your key", "Switch the AI on and set a monthly limit in rand"],
    pay: "Your AI provider bills you for what you use. The AI pauses when your estimated cost reaches your limit.",
    link: { href: "/queue/docs/ai", label: "AI setup guide" },
  },
  {
    id: "payments",
    Icon: CreditCard,
    name: "Card payments",
    summary: "Take a deposit or full payment.",
    plan: "Business",
    text: "Ask customers to pay when they book, on WhatsApp through a payment link or at the kiosk with a QR code. The money goes straight to your own account with the provider.",
    providers: ["Yoco", "Ozow", "PayFast", "Paystack", "Peach Payments"],
    need: ["An account with one of these providers", "The keys or merchant details it gives you"],
    steps: ["Open Settings, then Payments, and choose your provider", "Enter your details and start in test mode", "Set full payment, a deposit or pay after the service, then switch to live"],
    pay: "Your payment provider charges its own fees. ZozoQueue never holds your customers’ money.",
    link: { href: "/queue/docs/payments", label: "Payments setup guide" },
  },
  {
    id: "sms",
    Icon: MessageSquareText,
    name: "SMS",
    summary: "Reach customers by text too.",
    plan: "Business",
    text: "Send booking and queue messages by SMS. For each message you choose: SMS only, WhatsApp and SMS, SMS only if WhatsApp can’t send, or no SMS.",
    providers: ["SMSPortal", "BulkSMS"],
    need: ["An SMSPortal or BulkSMS account with credits", "An API key or token from that account"],
    steps: ["Connect your account in Settings", "Send yourself a test message", "Choose which messages go by SMS"],
    pay: "Your SMS provider bills you directly for the messages you send.",
    link: { href: "/queue/products/sms-email", label: "See SMS messages" },
  },
]

export default function IntegrationsPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="integrations" />

      <section className={own.hero}>
        <div className={own.inner}>
          <h1>Connect the accounts you already trust.</h1>
          <p className={own.lead}>WhatsApp, AI, card payments and SMS. Each one is your own account, and you connect only what you need.</p>
          <nav className={own.jump} aria-label="Integrations on this page">
            {INTEGRATIONS.map(({ id, Icon, name, summary }) => (
              <a key={id} href={`#${id}`}>
                <span className={own.icon}>
                  <Icon size={22} aria-hidden="true" />
                </span>
                <strong>{name}</strong>
                <span>{summary}</span>
              </a>
            ))}
          </nav>
        </div>
      </section>

      {INTEGRATIONS.map((item) => (
        <section key={item.id} id={item.id} className={own.block}>
          <div className={own.inner}>
            <div className={own.split}>
              <div>
                <p className={own.plan}>{item.plan}</p>
                <h2>{item.name}</h2>
                <p className={own.text}>{item.text}</p>
                <ul className={own.providers} aria-label="Works with">
                  {item.providers.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <h3>What you need</h3>
                <ul className={own.need}>
                  {item.need.map((n) => (
                    <li key={n}>
                      <Check size={16} strokeWidth={3} aria-hidden="true" />
                      {n}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={own.card}>
                <h3>How to connect</h3>
                <ol>
                  {item.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                <div className={own.pay}>
                  <strong>Who you pay</strong>
                  <p>{item.pay}</p>
                </div>
                <a className={own.more} href={item.link.href}>
                  {item.link.label} <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </section>
      ))}

      <QueueFooter />
    </div>
  )
}
