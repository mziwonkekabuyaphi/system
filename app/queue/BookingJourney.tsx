// app/queue/BookingJourney.tsx
// One booking followed from WhatsApp to the chair. Used on /queue and /queue/how-it-works.
// Only claim what is live in the app.
import s from "./bookingJourney.module.css"

const STEPS = [
  { title: "Book one visit, several services", text: "A customer can add more than one service to the same booking or queue spot, up to the limit you set." },
  { title: "A reminder goes out on WhatsApp", text: "Switch reminders on and choose how long before the appointment they are sent." },
  { title: "They follow along from a link", text: "No login. A booking link shows the time and status, with change and cancel. A queue link shows their ticket, people ahead and estimated turn." },
  { title: "Check in by scanning their ticket", text: "Staff scan the QR code on the booking ticket with a phone. Pick the Classic or Express layout and edit the wording. QR tickets are on the Business plan." },
  { title: "Each staff member sees their own screens", text: "Give a staff phone the live queue, today’s appointments or booking check-in. You tick what each person can open." },
  { title: "You see the day by person", text: "One column per staff member, with appointments and walk-ins together, so you can hand a walk-in to whoever has a gap." },
]

export function BookingJourney() {
  return (
    <section className={s.band} id="visit" aria-labelledby="visit-title">
      <div className={s.wrap}>
        <h2 id="visit-title">From “can I book?” to in the chair</h2>
        <ol className={s.list}>
          {STEPS.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
