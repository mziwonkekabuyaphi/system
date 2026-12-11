# Lounge module: phase 2 (Floor) on top of phase 1c

Copy everything into your repo root (same folders), then from the repo root:

    python3 apply_lounge_wiring.py --check     # shows what it will change
    python3 apply_lounge_wiring.py             # applies it (safe to re-run; stops without writing if a spot has moved)

Both SQL migrations are already applied to Ndithini Platform; the files are here so your repo has them.

New in this release: Lounge > Floor (pods in zones, timed sessions, extend/end, hire items, mark paid, cleaning gate,
out-of-service), Floor setup (zones, pods, hire items) and a "Floor rules" drawer in Lounge > Members.

Test list (nothing here has been run against your app):
 1. Lounge > Members > Floor rules: check the defaults (120 min, +30 x2, 2 sessions per visit, cleaning gate on).
 2. Lounge > Floor > Floor setup: add a zone, two pods, a couple of hire items.
 3. Door: check a member in. Floor: Start session in a pod (only people inside can be seated).
 4. Extend, add items, End: the pod goes to "Needs cleaning" and can't start until "Sanitised" (tick all items).
 5. Try to start a 3rd session for one visit, two sessions in one pod, and a session for someone not checked in: each is refused.
 6. Mark the bill paid; set a pod out of service and back.
 7. Shisha, booking, queue and events behave exactly as before.

Not in this release: WhatsApp "time nearly up" reminders (needs a scheduler job), wallet payment, guest passes, closing checklist.
