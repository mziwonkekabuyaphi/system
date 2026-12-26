Lounge TV display + plan gating (Starter: none, Standard: Floor board, Club: Floor board + Door welcome)
Built against your system-main_1.zip (26 Dec). Checked: the patch applies cleanly to it, and your repo's own tsc reports the same errors before and after (none from these files).

Apply (from repo root, on a branch):   patch -p1 < lounge-tv.patch      (or copy the files in this zip over the repo)
Run the migrations in name order:
  supabase/migrations/20261227130000_lounge_plan_included_addons.sql
  supabase/migrations/20261227130100_lounge_display_settings.sql

Then: Platform > Lounge (tick TV display per plan) > Lounge > Floor > TV display (switch on, save) > open /display/<slug>/lounge
