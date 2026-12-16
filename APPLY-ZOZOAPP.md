# ZozoApp platform site: how to apply

1. Copy every file in this zip over your repo (same paths). Folder `app/(zozo)` is new; the brackets are part of the name.

2. DELETE these from your repo (the old booking and queue site at "/"; /queue already has its own copy of everything):
   - app/page.tsx
   - app/landing.module.css
   - app/demo/            (whole folder)

3. Commit and deploy. Nothing else to configure (no SQL, no env variables).

## What you get
- "/"         ZozoApp home: sells all modules, with Live and "Site coming soon" cards
- "/pricing"  how each module is billed, links to each module's own pricing page
- Old links   /demo and /demo/... now redirect to /queue and /queue/...

## Files changed (besides the new app/(zozo) folder)
- app/layout.tsx, app/manifest.ts   app name is now ZozoApp (was ZozoQueue)
- app/sitemap.ts                    adds /pricing and the /queue pages
- next.config.ts                    /demo -> /queue redirects (was /demo -> /)
- components/marketing/ProductSwitcher.tsx   ZozoQueue now points to /queue; new "ZozoApp" entry points to /
- app/shisha/ShishaFooter.tsx, app/lounge/LoungeFooter.tsx   ZozoQueue link fixed; "All products: ZozoApp" added
- app/shisha/guide/page.tsx         3 links /demo/docs/... changed to /queue/docs/...
- app/globals.css                   comment only

## Adding the next module's website later
Edit only app/(zozo)/modules.ts: set href and pricingHref to the new routes and change status from "soon" to "live".
The home page cards, Products menu, footer and pricing page all update from that one file.

## Please check
- Names ZozoEvents, ZozoOrders, ZozoTables, ZozoPassport, ZozoStaff are placeholders I chose; rename them in modules.ts.
- The "How it is billed" wording on /pricing (Monthly plans / Pay per use) is my reading of your code; correct it in modules.ts.
- The ZozoQueue top bar links back to ZozoApp only through its Products menu; add a direct link if you want one.
