-- A plan can be billed monthly or yearly (chosen at Platform > Pricing). Pay as you go includes 1 staff member.
alter table public.shisha_plans add column if not exists billing_period text not null default 'month' check (billing_period in ('month','year'));
update public.shisha_plans set included_staff = 1 where is_pay_as_you_go;
