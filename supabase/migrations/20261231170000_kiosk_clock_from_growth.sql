-- Self-service kiosk and Staff profiles & PIN clock-in start at the Growth plan (not Mahala or Solo).
-- The plan cards on the website are built from plan_modules, so they update from this too. Safe to run twice.

delete from public.plan_modules
 where plan_key in ('free', 'solo')
   and module_id in (select id from public.modules where key in ('kiosk', 'staff_clock_in'));

-- The kiosk is already plan-gated. Clock-in was not, so removing it from a plan had no effect.
update public.modules set plan_gated = true where key = 'staff_clock_in';
