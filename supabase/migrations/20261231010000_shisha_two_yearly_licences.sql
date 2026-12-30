-- Two yearly licences: Venue (hookah cap) and Unlimited. Both stay off sale until priced at Platform > Pricing.
alter table public.shisha_plans add column if not exists hookah_limit int check (hookah_limit > 0);
alter table public.shisha_plans add column if not exists unlimited_staff boolean not null default false;

update public.shisha_plans set billing_period = 'year', hookah_limit = 25, price_cents = 0, is_active = false,
  description = 'Yearly licence for up to 25 hookahs.' where key = 'venue';
insert into public.shisha_plans (key, name, description, is_pay_as_you_go, billing_period, unlimited_staff, sort_order, is_active)
values ('unlimited', 'Unlimited', 'Yearly licence with no limits.', false, 'year', true, 50, false)
on conflict (key) do nothing;

create or replace function public.check_shisha_hookah_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap int;
begin
  if new.archived_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.archived_at is null then return new; end if;
  select p.hookah_limit into cap from tenants t join shisha_plans p on p.key = t.shisha_plan_key where t.id = new.tenant_id;
  if cap is not null and (select count(*) from shisha_devices where tenant_id = new.tenant_id and archived_at is null) >= cap then
    raise exception 'Your licence covers % hookahs. Upgrade to add more.', cap;
  end if;
  return new;
end $$;

drop trigger if exists shisha_hookah_limit on public.shisha_devices;
create trigger shisha_hookah_limit before insert or update of archived_at on public.shisha_devices
  for each row execute function public.check_shisha_hookah_limit();
