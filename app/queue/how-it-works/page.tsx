import "../../auth/theme.css"; // same --qless-* tokens as the landing page
import styles from "../demo.module.css";
import { QueueNav } from "../QueueNav"
import { QueueFooter } from "../QueueFooter";
import { HowItWorks } from "../HowItWorks";
import { BookingJourney } from "../BookingJourney";

export const metadata = {
  title: "How ZozoQueue works — WhatsApp & kiosk booking and queueing",
  description:
    "See how a customer goes from a WhatsApp message or a kiosk tap to a confirmed spot.",
};

const SIGN_UP_URL = "https://system-eta-azure.vercel.app/signup";
const HOME_URL = "/queue";
const HOW_URL = "/queue/how-it-works";
const CONTACT_EMAIL = "hello@ndithini.com";
/** Legal pages. Leave empty until the pages exist: the footer only shows a link when it is set. */

// ---------------------------------------------------------------------------
// Copy lives in these lists so it can be edited without touching the layout.
// Only claim what is live.
// ---------------------------------------------------------------------------

/** "A day in the shop": the use case, told as it happens. */
const DAY: Array<{ time: string; title: string; text: string }> = [
  {
    time: "22:48",
    title: "A customer books while the shop is closed",
    text: "Sipho messages after hours. The assistant shows real open times and confirms Saturday at 10:30. Nobody picked up a phone.",
  },
  {
    time: "08:55",
    title: "Staff clock in at the door",
    text: "Each person taps their PIN on the shared tablet. Hours are recorded for payroll, with no timesheets.",
  },
  {
    time: "09:10",
    title: "A walk-in checks themselves in",
    text: "The kiosk prints them a ticket with an estimated wait. If they shared a WhatsApp number, they’re messaged when it’s nearly their turn.",
  },
  {
    time: "11:30",
    title: "Appointments and walk-ins share one list",
    text: "Booked customers are pulled into the live queue shortly before their time, so your staff call names from one board.",
  },
  {
    time: "12:05",
    title: "A haircut and a beard oil go on one sale",
    text: "With the Till add-on, staff ring up both at the counter, take cash, card or EFT, and the stock of beard oil drops by one.",
  },
  {
    time: "16:12",
    title: "A cancellation fills itself",
    text: "A customer cancels on WhatsApp. Whoever is on the waitlist for that day is messaged and can take the slot in a few taps.",
  },
  {
    time: "18:00",
    title: "Close up",
    text: "Visits are counted for your plan, and clocked hours become gross pay with PAYE and UIF estimated for you.",
  },
];

const STEPS: Array<{ title: string; text: string }> = [
  {
    title: "A customer arrives through either door",
    text: "They message your WhatsApp number (or scan the QR code at the door), or tap the kiosk as they walk in. No app to download, no account to create.",
  },
  {
    title: "Services, staff and hours are checked live",
    text: "The AI and the kiosk work from the same list of what you offer, who’s working and when you’re open, so neither offers a slot that doesn’t exist.",
  },
  {
    title: "A booking or queue spot is confirmed on the spot",
    text: "No back-and-forth. On WhatsApp they get a reference and a time. At the kiosk they get a printed ticket with their number, place in line and estimated wait, or a booking reference slip if they booked. If you ask for payment, they get a card payment link (a QR code on the kiosk) and the booking confirms once they have paid.",
  },
  {
    title: "You see it land on your dashboard, live",
    text: "Chats, kiosk check-ins and bookings sit on one board, tagged by where they came from. Call the next customer, reschedule, or jump into a chat yourself.",
  },
  {
    title: "Customers are kept in the loop",
    text: "An appointment reminder if you switch it on, a WhatsApp heads-up when it’s nearly their turn (kiosk customers just opt in), and a message when it’s time. If the day is full, a waitlist message the moment a slot opens.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className={styles.page}>
      <QueueNav current="how" />

      <section id="how">
        <div className={styles.wrapWide}>
          <p className={styles.sectionLabel}>How it works</p>
          <div className={styles.sectionHead}>
            <h1>From a WhatsApp message to a confirmed spot, with nobody answering the phone.</h1>
          </div>
          <HowItWorks steps={STEPS} />
        </div>
      </section>

      <BookingJourney />

      <section className={styles.flow} id="day">
        <div className={styles.wrap}>
          <p className={styles.sectionLabel}>A day in the shop</p>
          <div className={styles.sectionHead}>
            <h2>One ordinary Saturday, with ZozoQueue running the front desk.</h2>
          </div>
          <ol className={styles.timeline}>
            {DAY.map((item) => (
              <li key={item.time} className={styles.tlItem}>
                <span className={styles.tlTime}>{item.time}</span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={styles.wrap} style={{ textAlign: "center" }}>
          <h2 style={{ margin: "0 auto" }}>Want to see it on your own shop?</h2>
          <p style={{ marginLeft: "auto", marginRight: "auto" }}>
            We&rsquo;ll run ZozoQueue on your own WhatsApp number and kiosk, with your own services and hours, in a
            20-minute walkthrough.
          </p>
          <div className={styles.heroCtas} style={{ justifyContent: "center" }}>
            <a className={`${styles.btn} ${styles.btnPrimary}`} href={`${HOME_URL}#contact`}>
              Book a demo
            </a>
            <a className={`${styles.btn} ${styles.btnSecondary}`} href={SIGN_UP_URL}>
              Try for free
            </a>
          </div>
        </div>
      </section>

      <QueueFooter />
    </div>
  );
}
