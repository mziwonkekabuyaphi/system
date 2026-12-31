# ZozoEvents yearly licences

Built against your system-main.zip. Type check shows no new errors, the licence date tests pass, the app builds,
and the migration runs twice cleanly on an empty test Postgres. Not tried against your real data or signed-in screens.

## Apply
1. On a branch, upload the files in this zip over your repo (same paths), and DELETE app/events/pricing/PriceCalculator.tsx.
   Or run: patch -p1 < event-licences.patch
2. Run supabase/migrations/20261231000000_event_licences.sql in Supabase (safe to run twice).
3. Deploy. vercel.json adds a daily job, /api/cron/event-licences (uses your existing CRON_SECRET).
4. Platform > Licences: check prices and limits, then issue a licence.

Run the migration before or right after deploying. Without it, billing carries on as before but no licence can be issued.
The public pricing pages show the yearly editions as soon as you deploy.

## How it behaves
- A shop with no licence is billed exactly as before.
- A licence starts on the 1st. Months under licence have no monthly, ticket, box office or table charges.
- Renewal invoice 30 days before the end. It activates when you mark it paid.
- 30 days' grace, then no new events. Events on sale keep selling and the gate keeps scanning.
  A lapsed venue is NOT moved back to per-ticket billing, so chase or cancel unpaid ones.
- Licensed venues must pair gate phones. An event already running when the licence takes effect is left alone.
- Issuing switches Box office and Tables on or off to match the edition.
- Voiding a licence invoice cancels that licence. To give one away, issue it at R0.
- Upgrade: cancel the licence (it runs to the end of the month), then issue the new one from next month.
  No automatic pro-rata credit for the unused part.

## Not built
- Automatic email or WhatsApp renewal reminders (there is an in-app notice from 60 days).
- Multiple venues and priority support are not enforced in software; priority support is listed on Enterprise.
