# Industry picker for ZozoQueue live demo

## What this adds

When someone opens `/queue/dashboard`, they pick an industry (or land with `?industry=barber`). Sample services, shop name, staff titles and settings match that industry.

Supported packs: `barber`, `beauty`, `clinic`, `workshop`, `retail`.

## Files to copy into the repo

```
app/queue/dashboard/demoIndustries.ts   (new)
app/queue/dashboard/services.ts
app/queue/dashboard/LiveDemo.tsx
app/queue/dashboard/settings/demoActions.ts
app/queue/IndustryDashboard.tsx
app/shisha/dashboard/LiveDemo.tsx       (loungeHours flag only)
```

## Links

- Nav “Live demo” can stay `/queue/dashboard` (picker first).
- Industry pages: `/queue/dashboard?industry=clinic` (already wired from IndustryDashboard).
- Unknown industry query → picker.

## Note

Shisha `setDemoSettingsShop` now needs `loungeHours: true` so evening hours still apply only for the lounge demo.
