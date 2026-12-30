-- Flat team-size pricing for Booking & Queue: no per-visit fee, no per-staff fee.
-- Run AFTER the matching code is deployed. Keys 'growth' and 'business' are kept.
begin;

insert into plans (key, name, price_cents, currency, visit_limit, visit_limit_period, staff_limit,
                   price_per_visit_cents, included_staff, extra_staff_price_cents, visits_per_staff, sort_order, is_active)
values ('solo', 'Solo', 14900, 'ZAR', null, 'monthly', 1, null, 1, null, null, 1, true);

insert into plan_modules (plan_key, module_id)
select 'solo', id from modules
where key in ('booking','queue','live_dashboard','kiosk','staff_clock_in','business_hours','whatsapp');

update plans set visit_limit = 50, visit_limit_period = 'monthly', sort_order = 0 where key = 'free';

update plans set price_cents = 34900, included_staff = 5, staff_limit = 5, sort_order = 2,
  visit_limit = null, price_per_visit_cents = null, extra_staff_price_cents = null, visits_per_staff = null
where key = 'growth';

update plans set price_cents = 79900, staff_limit = null, sort_order = 3,
  visit_limit = null, price_per_visit_cents = null, extra_staff_price_cents = null, visits_per_staff = null
where key = 'business';

commit;
