import type { ReactNode } from "react";
import styles from "../docs.module.css";
import { Table } from "../Table";
import { DocsShell } from "../DocsShell";

export const metadata = {
  title: "Multiple locations — ZozoQueue docs",
  description:
    "Run more than one branch on the Business plan: each location has its own queue, bookings, staff and opening hours, and its own kiosk and waiting-area screen links.",
};

// Checked against Settings > Locations in the product.

const EACH = [
  ["Its own queue and bookings", "Customers join the queue or book at the branch they choose."],
  ["Its own staff", "You pick who works at each branch. Only they can take appointments there."],
  ["Its own opening hours", "Give a branch its own hours, or let it follow the shop’s opening hours."],
  ["Its own kiosk and TV links", "Each branch has its own kiosk and waiting-area screen address, with its own QR code."],
  ["Its own details", "Name, and an optional address, phone number and time zone."],
];

const STEPS = [
  ["Open Locations", "In Settings, open Locations. Your shop starts with one location, which is the default."],
  ["Add a branch", "Press add, and give it a name such as “Sandton branch”. The address, phone and time zone are optional. The time zone is only needed if the branch is in a different one."],
  ["Choose who works there", "Pick the staff for that branch. Only they can take its appointments. With nobody assigned, customers can’t book appointments at that branch yet."],
  ["Set its opening hours", "Leave it on the shop’s hours, or switch on “This branch has its own opening hours” and set them."],
  ["Copy its links", "Copy the branch’s kiosk and waiting-area TV links, and put them on that branch’s kiosk and TV."],
];

const NOTES = [
  "The default location is used when a customer doesn’t pick a branch. To archive the default, make another location the default first.",
  "A branch is archived, never deleted. It is hidden from customers and staff, its history is kept, and you can restore it.",
  "A branch with people still waiting or future bookings can’t be archived yet.",
  "A branch’s web address name is fixed when you create it, because it is printed on its kiosk and TV links and QR codes.",
  "You can have up to 25 locations.",
  "If a shop leaves the Business plan, it keeps seeing the branches it already has and can archive them, but can’t add or restore branches.",
  "A shop with one location sees no change. Everything works as before.",
];

const QA = [
  ["Which plan has multiple locations?", "The Business plan."],
  ["Do all my branches share one dashboard?", "Yes. You manage them all from the same business, and each branch has its own queue, bookings, staff and hours."],
  ["How do customers pick a branch?", "By using that branch’s own link or kiosk. If they don’t pick one, they go to your default location."],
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

export default function LocationsPage() {
  return (
    <DocsShell current="locations">
      <div className={styles.block}>
        <h1>Multiple locations</h1>
        <p>
          Included in the Business plan. Run more than one branch from the same business, each with its own queue, bookings,
          staff and opening hours.
        </p>
      </div>

      <nav aria-label="On this page">
        <ul className={styles.jump}>
          <li><a href="#each">What each branch has</a></li>
          <li><a href="#steps">Adding a branch</a></li>
          <li><a href="#notes">Good to know</a></li>
          <li><a href="#questions">Common questions</a></li>
        </ul>
      </nav>

      <div id="each" className={`${styles.block} ${styles.detail}`}>
        <h2>What each branch has</h2>
        <Table head={["Part", "What it means"]} rows={EACH} />
      </div>

      <div id="steps" className={styles.block}>
        <h2>Adding a branch</h2>
        <ol className={styles.steps}>
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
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
