import styles from "../docs.module.css";
import { Table } from "../Table";
import { DocsShell } from "../DocsShell";

export const metadata = {
  title: "Till & retail — ZozoQueue docs",
  description: "Sell services and products at the counter: switching Till on, making a sale, voiding one, and stock.",
};

// Keep in step with app/admin/pos and the create_pos_sale / void_pos_sale database functions.
const SETUP = [
  ["Ask us to switch it on", "Till is an add-on for shops with Booking or Queue."],
  ["Check your services", "Your active services and their prices are already on the till."],
  ["Add your products", "Under Products, add what you sell with a price. Track stock for the items you want counted."],
  ["Open Till", "Find it in your dashboard. You need permission to sell."],
];

const SALE = [
  ["Tap what they’re buying", "Services and products can go on the same sale."],
  ["Choose how they pay", "Cash, card or EFT, or split the total across them. For cash, the till works out the change."],
  ["Check card or EFT", "The till records these payments but doesn’t charge them. Use your own card machine or bank."],
  ["Complete the sale", "If the connection drops, press Complete sale again. It is only recorded once."],
];

const RULES = [
  ["Stock", "Tracked products count down with each sale, and you can’t sell more than you have."],
  ["Price changes", "If a price changed since the till loaded, the sale stops so you can check the new total."],
  ["Latest sales", "The last 10 sales, with what was sold and how it was paid."],
  ["Voiding", "Needs a manager permission and a reason. You can put products back in stock. The sale stays on record."],
  ["Refunds", "Voiding doesn’t send money back. Refund the customer yourself."],
  ["Stock take", "Counting your shelves in the system is a separate add-on."],
];

export default function TillDocsPage() {
  return (
    <DocsShell current="till">
      <div className={styles.block}>
        <h1>Till &amp; retail</h1>
        <p>
          Sell services and products at your counter, in the same system as your bookings and queue.{" "}
          <a href="/queue/products/till">Try a sample sale</a>.
        </p>
      </div>
      {([["Switching it on", SETUP], ["Making a sale", SALE]] as const).map(([heading, steps]) => (
        <div key={heading} className={styles.block}>
          <h2>{heading}</h2>
          <ol className={styles.steps}>
            {steps.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <div className={`${styles.block} ${styles.detail}`}>
        <h2>Good to know</h2>
        <Table head={["About", "How it works"]} rows={RULES} />
      </div>
    </DocsShell>
  );
}
