import type { ReactNode } from "react";
import styles from "../docs.module.css";
import { Table } from "../Table";
import { DocsShell } from "../DocsShell";

export const metadata = {
  title: "Staff, shifts & the staff WhatsApp bot — ZozoQueue docs",
  description:
    "Staff on every plan, the PIN-pad clock-in tablet, rotas and shift swaps, and the WhatsApp staff bot that shows staff their shifts and sends shift and pay alerts.",
};

// Checked against the staff, Shifts and Payroll screens, the staff WhatsApp bot and the staff WhatsApp messages
// in the product. Plan limits come from the plans table: check the pricing page for the current numbers.

const PLANS = [
  ["Mahala (free)", "1 staff member and the PIN-pad clock-in tablet.", "No rota, payroll or WhatsApp."],
  ["Growth", "Up to 8 staff, with extra people charged per person beyond those included.", "Clock-in, rota and shift swaps, payroll and payslips, and WhatsApp for staff."],
  ["Business", "No staff limit, with extra people charged per person beyond those included.", "Everything in Growth."],
];

const CLOCK = [
  ["The clock-in pad", "Open the clock-in address on a shared tablet at the shop. Staff enter their PIN to clock in or out. No login is needed."],
  ["Each person’s PIN", "You create a PIN when you add the person. It must be unique in your shop, and you see it once. You can reset it, which makes a new 6-digit PIN."],
  ["Look and wording", "Choose a dark, light or custom background, and reword what staff see. A custom logo and brand colour come with the Business plan."],
  ["If someone forgets", "An owner or admin can force a clock-out from the people clocked in right now."],
];

const ROTA = [
  ["Shift types", "Create types such as Morning, Evening or Weekend, each with its own times."],
  ["Schedules", "Create a weekly, bi-weekly or monthly schedule and add shifts. It starts as a draft that staff can’t see until you publish it."],
  ["Repeat a pattern", "Fill a schedule for one person with a repeating pattern. It skips days that already have that shift or would clash with another shift."],
  ["Attendance", "Shifts are matched with the clock-in pad, so each one shows on time, late or no-show. You can excuse a late or no-show when there was a good reason."],
  ["Attendance and swap rules", "Set the late grace time, when a no-show is called, how early staff may clock in, whether a colleague must agree to a swap, and the minimum notice for a swap."],
];

const IDENTIFY = [
  ["Add their mobile number", "When you create the staff member, put in their phone number and tick “Send WhatsApp notifications”."],
  ["Send the verification message", "Press “Send verification message” on the person. They get a WhatsApp from your shop number."],
  ["They reply YES", "Once they reply YES, the number is verified and they are recognised as staff when they message your shop."],
];

const BOT = [
  ["📅 My shifts", "Their next shifts, from rotas you have published."],
  ["🔁 Ask for a swap", "Pick one of their shifts, pick a colleague, pick one of the colleague’s shifts or just ask them to cover, add a note and confirm."],
  ["📥 Swaps for me", "Accept or decline a colleague’s swap request."],
  ["📤 My requests", "See the status of their swap requests, and cancel one that is still open."],
  ["✅ Approvals", "Managers only: approve or decline swaps that need a manager."],
];

const ALERTS = [
  ["Confirm their number", "Sent when you press “Send verification message”. They reply YES."],
  ["Shifts published", "Sent when you publish a rota with shifts for them."],
  ["Shifts changed", "Sent when their shifts are added, moved or removed. Several edits within about 10 minutes become one message."],
  ["Shift swap asked", "Sent to the colleague who is asked to swap or cover."],
  ["Shift swap decided", "Sent to the people involved when a swap is approved, declined, rejected or cancelled."],
  ["Pay processed", "Sent when their pay is marked as paid. It does not include the payslip itself: they are told to ask their manager."],
];

const PAY = [
  ["How people are paid", "Hourly, commission or hybrid, set for each person."],
  ["Payslips", "Owner / Admin calculate a pay period, mark it paid and download each payslip as a PDF."],
  ["Who sees pay", "Only Owner / Admin logins. Staff never see what others earn."],
];

const NOTES = [
  "Staff on WhatsApp is optional. Without a connected WhatsApp number, staff still clock in with their PIN, and you run the rota in the dashboard.",
  "WhatsApp for staff uses your own WhatsApp number, so Meta’s message charges apply as they do for customer messages.",
  "The bot only answers a number that a staff member has opted in with and verified. Everyone else gets the normal customer menu.",
  "Staff can also type “my shifts”, “swap” or “staff” to open the staff area.",
  "Only published shifts are shown or swappable, and swaps follow your minimum notice and approval rules.",
  "You can switch each staff message on or off under your WhatsApp message settings.",
];

const QA = [
  ["Does every plan include staff?", "Yes, every plan lets you add staff and use the PIN-pad clock-in. Mahala is limited to one person. Rotas, swaps, payroll and the staff WhatsApp bot come with Growth and Business."],
  ["Do staff need a login?", "No. Staff who only clock in and use WhatsApp don’t need a dashboard login."],
  ["Can staff get their payslip on WhatsApp?", "They get a WhatsApp when their pay is processed, but the payslip PDF itself isn’t sent. Owner / Admin download it from payroll."],
  ["What if I don’t use WhatsApp at all?", "Everything except the staff WhatsApp bot and alerts still works: clock-in, the rota in the dashboard, attendance and payroll."],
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

export default function StaffPage() {
  return (
    <DocsShell current="staff">
      <div className={styles.block}>
        <h1>Staff, shifts &amp; the staff WhatsApp bot</h1>
        <p>
          Every plan includes staff and a PIN-pad clock-in tablet. On Growth and Business you also get rotas, shift
          swaps, payroll and payslips, and when your shop is connected to WhatsApp, your staff get a bot of their own:
          they can check their shifts, swap with a colleague and get shift and pay alerts on their phone.
        </p>
      </div>

      <nav aria-label="On this page">
        <ul className={styles.jump}>
          <li><a href="#plans">What each plan includes</a></li>
          <li><a href="#clock">Clock-in with a PIN pad</a></li>
          <li><a href="#rota">Rotas and attendance</a></li>
          <li><a href="#bot">The staff WhatsApp bot</a></li>
          <li><a href="#alerts">Alerts staff get</a></li>
          <li><a href="#pay">Payroll and payslips</a></li>
          <li><a href="#notes">Good to know</a></li>
          <li><a href="#questions">Common questions</a></li>
        </ul>
      </nav>

      <div id="plans" className={`${styles.block} ${styles.detail}`}>
        <h2>What each plan includes</h2>
        <Table head={["Plan", "Staff", "Staff features"]} rows={PLANS} />
        <p>The pricing page shows the current limits and what extra staff cost.</p>
      </div>

      <div id="clock" className={`${styles.block} ${styles.detail}`}>
        <h2>Clock-in with a PIN pad</h2>
        <Table head={["Part", "How it works"]} rows={CLOCK} />
      </div>

      <div id="rota" className={`${styles.block} ${styles.detail}`}>
        <h2>Rotas and attendance</h2>
        <p>Growth and Business. Find it under Shifts in the dashboard.</p>
        <Table head={["Part", "How it works"]} rows={ROTA} />
      </div>

      <div id="bot" className={styles.block}>
        <h2>The staff WhatsApp bot</h2>
        <p>
          Needs a connected WhatsApp number (see <a href="/queue/docs/whatsapp">Connect your WhatsApp</a>) and the Shifts
          feature on Growth or Business. First, the bot needs to know who your staff are:
        </p>
        <ol className={styles.steps}>
          {IDENTIFY.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p>After that, the staff member messages your shop number and opens the Staff area. They can:</p>
        <Table head={["Menu", "What it does"]} rows={BOT} />
      </div>

      <div id="alerts" className={`${styles.block} ${styles.detail}`}>
        <h2>Alerts staff get</h2>
        <Table head={["Message", "When it is sent"]} rows={ALERTS} />
      </div>

      <div id="pay" className={`${styles.block} ${styles.detail}`}>
        <h2>Payroll and payslips</h2>
        <Table head={["Part", "How it works"]} rows={PAY} />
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
