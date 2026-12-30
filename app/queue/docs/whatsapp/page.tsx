import type { ReactNode } from "react";
import styles from "../docs.module.css";
import { Table } from "../Table";
import { DocsShell } from "../DocsShell";

export const metadata = {
  title: "Connect your WhatsApp number — ZozoQueue docs",
  description:
    "Connect your own WhatsApp number by signing in with Meta. We never see your Facebook password. WhatsApp is optional: the kiosk and web booking link work without it.",
};

// Checked against Settings > WhatsApp messages (the WhatsApp connection card) and the optional step shown
// right after "Create business".

const WITHOUT = [
  ["Walk-in kiosk", "Customers book or join the queue at the counter."],
  ["Web booking link", "Customers book from their phone on your booking page, with no WhatsApp needed."],
  ["Waiting-area screen", "Shows who is next."],
  ["Dashboard, staff and bookings", "Your team runs the day exactly the same way."],
];

const NEEDS = [
  ["A plan that includes WhatsApp", "Solo, Growth or Business. If your plan doesn’t include it, the card says so and shows no button."],
  ["Being the business owner", "Only the owner can connect WhatsApp."],
  ["A number for your business", "Use a number that isn’t already used in the WhatsApp or WhatsApp Business app."],
  ["A Meta (Facebook) login", "You sign in on Meta’s own pop-up. You can choose or create your WhatsApp Business account there."],
  ["A payment method with Meta", "Meta bills you directly for WhatsApp messages. You add the payment method in WhatsApp Manager."],
];

const STEPS = [
  ["Open the connection card", "In Settings, open WhatsApp messages. The WhatsApp connection card is at the top. If your plan includes WhatsApp, you are also offered this right after you create your business, and you can press “Skip for now” and do it later."],
  ["Press Connect WhatsApp", "A Meta (Facebook) pop-up opens. It is Meta’s page, not ours."],
  ["Sign in and choose your number", "Sign in with Meta, choose or create your WhatsApp Business account, and add or pick your number. Your password goes to Meta only."],
  ["Let us finish the connection", "When the pop-up closes, we check the connection with Meta and switch it on. This takes a moment. Don’t close the page."],
  ["Check it", "The badge says “Connected” and your number appears next to it. Your automatic WhatsApp messages are then set up for you, and Meta has to approve them before they can be sent."],
  ["Add a payment method", "In Meta’s WhatsApp Manager, add a payment method so Meta can bill you for messages."],
];

const STATES = [
  ["Not connected", "Nothing is connected yet. Press Connect WhatsApp."],
  ["Setting up", "It was started but not finished, for example if the pop-up was closed half-way. Press Finish connecting."],
  ["Connected", "Customers can message your number. The button now reads Reconnect or change number."],
  ["Needs attention", "Something stopped it, and the card shows why. Read the message, then press Try again."],
];

const SAFE = [
  "You sign in on Meta’s own pop-up. We never see your Meta or Facebook password.",
  "Meta gives our system a connection key for your WhatsApp account only. Your browser never sees it.",
  "We keep that key in secure, encrypted storage, not in an ordinary table.",
  "We only connect after Meta confirms the number really belongs to the account you chose.",
  "Only the business owner can connect or change the number.",
];

const NOTES = [
  "A shop has one WhatsApp number at a time.",
  "If you connect a different number, your current number stops receiving customer messages. You are asked to confirm first.",
  "If the number you pick can’t be used (for example it is already in the WhatsApp Business app), nothing is saved, and you are told why.",
  "If we set the connection up for you, the card says “Set up for you by ZozoQueue”.",
  "Your own AI key (Claude or OpenAI) is the next step after your number is connected. See Your own AI.",
];

const QA = [
  ["Do I have to use WhatsApp?", "No. WhatsApp is optional. The kiosk, the web booking link, the waiting-area screen and the dashboard all work without it. Connect it later whenever you want."],
  ["Do you see my Facebook password?", "No. You sign in on Meta’s pop-up, so your password goes to Meta and never to us."],
  ["Who pays for the WhatsApp messages?", "You do. Meta bills you directly, and you add the payment method in WhatsApp Manager."],
  ["Can I use the number I already have in the WhatsApp app?", "Not directly. Use a number that isn’t already used in the WhatsApp or WhatsApp Business app. If you’re unsure, talk to us first so nothing is interrupted."],
  ["Do I need WhatsApp to use my own AI?", "Yes. The AI answers customers inside your WhatsApp chats, so connect your number first. Shops that only use the kiosk and web link don’t need an AI key."],
];

function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className={styles.faqItem}>
      <summary>
        {q}
        <svg className={styles.faqIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </summary>
      <p className={styles.faqAnswer}>{children}</p>
    </details>
  );
}

export default function WhatsAppPage() {
  return (
    <DocsShell current="whatsapp">
      <div className={styles.block}>
        <h1>Connect your WhatsApp number</h1>
        <p>
          Let customers book, join the queue and get updates on your own WhatsApp number. You connect it by signing in with
          Meta, and we never see your password. It is optional, so shops that prefer the kiosk and the web booking link
          can skip it.
        </p>
      </div>

      <nav aria-label="On this page">
        <ul className={styles.jump}>
          <li><a href="#optional">It’s optional</a></li>
          <li><a href="#needs">What you need</a></li>
          <li><a href="#safe">Your password and your data</a></li>
          <li><a href="#steps">Connecting it</a></li>
          <li><a href="#states">What the card shows</a></li>
          <li><a href="#notes">Good to know</a></li>
          <li><a href="#questions">Common questions</a></li>
        </ul>
      </nav>

      <div id="optional" className={`${styles.block} ${styles.detail}`}>
        <h2>It’s optional</h2>
        <p>ZozoQueue is flexible. Without WhatsApp, everything else still works:</p>
        <Table head={["Part", "What it does without WhatsApp"]} rows={WITHOUT} />
      </div>

      <div id="needs" className={`${styles.block} ${styles.detail}`}>
        <h2>What you need</h2>
        <Table head={["You need", "Details"]} rows={NEEDS} />
      </div>

      <div id="safe" className={`${styles.block} ${styles.detail}`}>
        <h2>Your password and your data</h2>
        <ul>
          {SAFE.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>

      <div id="steps" className={styles.block}>
        <h2>Connecting it</h2>
        <ol className={styles.steps}>
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>

      <div id="states" className={`${styles.block} ${styles.detail}`}>
        <h2>What the card shows</h2>
        <Table head={["Badge", "What it means"]} rows={STATES} />
      </div>

      <div id="notes" className={`${styles.block} ${styles.detail}`}>
        <h2>Good to know</h2>
        <ul>
          {NOTES.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>

      <div id="questions" className={styles.block}>
        <h2>Common questions</h2>
        <div className={styles.faqList}>
          {QA.map(([q, a]) => (
            <Faq key={q} q={q}>{a}</Faq>
          ))}
        </div>
      </div>
    </DocsShell>
  );
}
