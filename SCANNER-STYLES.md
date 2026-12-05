# Event scanner: Classic and Express

Tenants choose their gate scanner in **Settings > Event settings > Gate scanner**.
No choice saved = **Classic**, exactly as today. Nothing changes for any tenant until they save that card.

## Apply
1. Run `supabase/migrations/20261206000000_event_scanner_settings.sql` (one new table, same RLS shape as the other event settings).
2. Deploy. Until the migration runs, the code reads the defaults (Classic), so deploy order is safe either way.

## What the card controls
Both scanners: gate opening time (was fixed at 3 hours), default gate name, sound, vibration, manual entry on/off, "Scan anyway" on/off.
Express only: how long a granted result stays (0.6 to 3 s), how long a refusal stays (until tapped, or 3 to 8 s),
back or front camera, live counts, Activity tab, guest name on the result.

## Why Express is faster
- Camera is already open on load and stays open between tickets.
- Uses the phone's native QR decoder (BarcodeDetector) where it exists, on the whole frame. Phones without it (iPhone Safari) fall back to html5-qrcode at 24 fps with no scan box.
- A different ticket scanned while a green result is showing takes over at once. Refusals always wait for a tap (unless the tenant sets a timer).
- Counts and feed update from the check-in's own answer; polling (8 s) only confirms them.
- Server: a successful tenant lookup is reused for 15 s per server instance (data.ts `authorizeScan`), so a scan is one database round trip (the check-in) instead of 4 or 5. This also speeds up Classic.

## Unchanged on purpose
`actions.ts` and the `scanner_check_in_ticket` / `scanner_check_in_contact` database functions. Both scanners call the same ones, so locking, entry counting and the scan log behave identically.

## Files
New: `app/scan/[slug]/ExpressScanner.tsx`, `express.css`, `camera.ts`, `shared.ts`, the migration, this file.
Changed: `lib/services/event-settings.ts`, `app/admin/events/event-settings-actions.ts`, `app/admin/settings/EventSettingsPanel.tsx`,
`app/scan/[slug]/{types.ts,data.ts,page.tsx,ScannerApp.tsx}`.
