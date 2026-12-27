-- VIP tables: guest passes (one QR per seat) and deposits (pay part now, the rest later).
-- Both are OFF until a shop switches them on (Event settings). Run BEFORE deploying the matching code.
-- Run after 20261228100000_event_cancel_reminders_timed_tiers.sql.

-- 1) Settings -------------------------------------------------------------------------------
alter table public.tenant_event_settings
  add column if not exists guest_passes_enabled boolean not null default false,
  add column if not exists deposits_enabled     boolean not null default false,
  add column if not exists deposit_percent      integer not null default 30,
  add column if not exists balance_mode         text    not null default 'deadline',
  add column if not exists balance_due_hours    integer not null default 48,
  add column if not exists forfeit_deposit      boolean not null default true,
  add column if not exists balance_reminders    boolean not null default true,
  add column if not exists balance_template     text;
alter table public.tenant_event_settings drop constraint if exists tenant_event_settings_deposit_check;
alter table public.tenant_event_settings add constraint tenant_event_settings_deposit_check check (
  deposit_percent between 5 and 95 and balance_mode in ('deadline', 'door') and balance_due_hours between 1 and 720);

-- Balance notices share the send log of reminders and cancellation notices.
alter table public.event_messages drop constraint if exists event_messages_kind_check;
alter table public.event_messages add constraint event_messages_kind_check
  check (kind in ('reminder', 'cancelled', 'balance_due', 'table_released'));

-- 2) Bookings: what the table costs, what is still owed, and the manual part of any refund -----
alter table public.vvip_bookings
  add column if not exists price_total     numeric(12,2),
  add column if not exists balance_due     numeric(12,2) not null default 0,
  add column if not exists balance_due_at  timestamptz,
  add column if not exists refunded_manual numeric(12,2) not null default 0;
alter table public.vvip_bookings drop constraint if exists vvip_bookings_balance_due_check;
alter table public.vvip_bookings add constraint vvip_bookings_balance_due_check check (balance_due >= 0 and refunded_manual >= 0);
update public.vvip_bookings set refunded_manual = refunded_amount where refund_method = 'manual' and refunded_manual = 0;

-- Every payment taken for a booking, so a refund goes back the way each part came in.
create table if not exists public.vvip_booking_payments (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  booking_id       uuid not null references public.vvip_bookings(id) on delete cascade,
  amount           numeric(12,2) not null check (amount > 0),
  method           text not null check (method in ('wallet', 'cash', 'card', 'eft')),
  kind             text not null check (kind in ('full', 'deposit', 'balance')),
  wallet_ledger_id uuid references public.wallet_ledger(id),
  created_by       uuid,
  created_at       timestamptz not null default now()
);
create index if not exists vvip_booking_payments_booking_idx on public.vvip_booking_payments (booking_id);
alter table public.vvip_booking_payments enable row level security;
revoke all on public.vvip_booking_payments from anon, authenticated;
grant select on public.vvip_booking_payments to authenticated;
drop policy if exists vvip_booking_payments_select on public.vvip_booking_payments;
create policy vvip_booking_payments_select on public.vvip_booking_payments for select
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'vvip.view'));

insert into public.vvip_booking_payments (tenant_id, booking_id, amount, method, kind, wallet_ledger_id, created_at)
select b.tenant_id, b.id, b.price_paid, b.payment_method, 'full', b.wallet_ledger_id, b.created_at
from public.vvip_bookings b
where b.price_paid > 0 and b.payment_method in ('wallet', 'cash', 'card', 'eft')
  and not exists (select 1 from public.vvip_booking_payments p where p.booking_id = b.id);
update public.vvip_bookings set price_total = price_paid where price_total is null;

-- 3) Guest passes ---------------------------------------------------------------------------
create table if not exists public.vvip_guest_passes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  booking_id    uuid not null references public.vvip_bookings(id) on delete cascade,
  seat_no       integer not null check (seat_no >= 1),
  qr_token      uuid not null unique default gen_random_uuid(),
  status        text not null default 'issued' check (status in ('issued', 'checked_in')),
  checked_in_at timestamptz,
  checked_in_by uuid,
  created_at    timestamptz not null default now(),
  unique (booking_id, seat_no)
);
alter table public.vvip_guest_passes enable row level security;
revoke all on public.vvip_guest_passes from anon, authenticated;
grant select on public.vvip_guest_passes to authenticated;
drop policy if exists vvip_guest_passes_select on public.vvip_guest_passes;
create policy vvip_guest_passes_select on public.vvip_guest_passes for select
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'vvip.view'));

-- 4) Guards ---------------------------------------------------------------------------------
create or replace function public.vvip_bookings_guard()
returns trigger language plpgsql set search_path to 'public'
as $function$
declare v_post boolean := coalesce(current_setting('app.vvip_post', true), '') = '1';
begin
  if tg_op = 'INSERT' then
    if new.tab_balance <> 0 and not v_post then
      raise exception 'A tab balance can only be set through the tab ledger';
    end if;
  else
    if new.tenant_id <> old.tenant_id or new.package_id <> old.package_id
       or new.customer_id <> old.customer_id or new.reference <> old.reference then
      raise exception 'Booking identity and price cannot be changed';
    end if;
    -- The amount paid only ever goes up, and only when a balance is paid through the engine.
    if new.price_paid <> old.price_paid
       and not (coalesce(current_setting('app.vvip_balance', true), '') = '1' and new.price_paid > old.price_paid) then
      raise exception 'Booking identity and price cannot be changed';
    end if;
    if (new.balance_due <> old.balance_due or new.price_total is distinct from old.price_total
        or new.refunded_manual <> old.refunded_manual) and not v_post then
      raise exception 'The balance can only be changed through the VVIP engine';
    end if;
    if new.tab_balance <> old.tab_balance and not v_post then
      raise exception 'A tab balance can only be changed through the tab ledger';
    end if;
  end if;
  return new;
end $function$;

-- 5) Deposit rules ----------------------------------------------------------------------------
-- (deposit, due_at) when a deposit applies to a table of this price at this event; no row otherwise.
create or replace function public._vvip_deposit_plan(p_tenant_id uuid, p_event_start timestamptz, p_price numeric)
returns table(deposit numeric, due_at timestamptz)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  s public.tenant_event_settings;
  v_deposit numeric(12,2);
  v_due timestamptz;
begin
  select * into s from public.tenant_event_settings where tenant_id = p_tenant_id;
  if not found or not s.deposits_enabled or coalesce(p_price, 0) <= 0 then return; end if;
  v_deposit := round(p_price * s.deposit_percent / 100.0, 2);
  if v_deposit <= 0 or v_deposit >= p_price then return; end if;
  if s.balance_mode = 'deadline' then
    v_due := p_event_start - make_interval(hours => s.balance_due_hours);
    if v_due <= now() then return; end if;   -- too close to the event: pay in full
  end if;
  return query select v_deposit, v_due;
end $function$;

-- The WhatsApp bot asks this before showing prices.
create or replace function public.vvip_deposit_plan_whatsapp(p_tenant_id uuid, p_package_id uuid)
returns table(deposit numeric, due_at timestamptz)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_pkg public.vvip_packages; v_event public.events;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select * into v_pkg from public.vvip_packages where id = p_package_id and tenant_id = p_tenant_id;
  if not found then return; end if;
  select * into v_event from public.events where id = v_pkg.event_id;
  return query select * from public._vvip_deposit_plan(p_tenant_id, v_event.start_time, v_pkg.price);
end $function$;

-- 6) Booking: now able to take a deposit instead of the full price ---------------------------
drop function if exists public._vvip_issue_booking(uuid, uuid, uuid, text, uuid, text, text);
create or replace function public._vvip_issue_booking(
  p_package_id uuid, p_table_id uuid, p_customer_id uuid, p_method text, p_actor uuid, p_notes text,
  p_idempotency_key text, p_deposit boolean default false)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pkg public.vvip_packages;
  v_event public.events;
  v_table public.vvip_tables;
  v_price numeric(12,2);
  v_charge numeric(12,2);
  v_balance numeric(12,2) := 0;
  v_due timestamptz;
  v_plan record;
  v_method text := p_method;
  v_wallet public.wallets;
  v_ledger public.wallet_ledger;
  v_id uuid := gen_random_uuid();
  v_ref text;
  v_b public.vvip_bookings;
begin
  perform set_config('app.vvip_post', '1', true);

  select * into v_pkg from public.vvip_packages where id = p_package_id for update;
  if not found then raise exception 'Package not found'; end if;
  if v_pkg.status <> 'active' then raise exception 'This package isn''t on sale'; end if;

  select * into v_event from public.events where id = v_pkg.event_id;
  if v_event.status <> 'active' then raise exception 'Tables aren''t on sale for this event'; end if;
  if v_event.end_time is not null and v_event.end_time < now() then raise exception 'This event has ended'; end if;

  if p_table_id is null then
    select t.* into v_table from public.vvip_tables t
    where t.package_id = v_pkg.id
      and not exists (select 1 from public.vvip_bookings b where b.table_id = t.id and b.status not in ('cancelled', 'no_show'))
    order by t.sort_order, t.created_at limit 1;
    if not found then raise exception 'No tables left in this package'; end if;
  else
    select * into v_table from public.vvip_tables where id = p_table_id and package_id = v_pkg.id;
    if not found then raise exception 'Table not found'; end if;
    if exists (select 1 from public.vvip_bookings b where b.table_id = v_table.id and b.status not in ('cancelled', 'no_show')) then
      raise exception 'That table is already booked';
    end if;
  end if;

  v_price := case when v_method = 'complimentary' then 0 else v_pkg.price end;
  if v_method <> 'complimentary' and v_price = 0 then v_method := 'free'; end if;
  v_charge := v_price;

  if p_deposit and v_price > 0 then
    select * into v_plan from public._vvip_deposit_plan(v_pkg.tenant_id, v_event.start_time, v_price);
    if v_plan.deposit is null then raise exception 'The payment terms changed. Please start again'; end if;
    v_charge := v_plan.deposit;
    v_balance := v_price - v_plan.deposit;
    v_due := v_plan.due_at;
  end if;

  if v_method = 'wallet' then
    v_wallet := public.wallet_get_or_create(v_pkg.tenant_id, p_customer_id);
    v_ledger := public._wallet_post(
      v_wallet.id, 'debit', 'purchase', v_charge, 'vvip_booking', v_id,
      'VVIP table: ' || v_pkg.name || ' (' || v_table.label || ')' || case when v_balance > 0 then ' deposit' else '' end,
      case when p_idempotency_key is not null then 'vvip-booking:' || p_idempotency_key end,
      jsonb_build_object('package_id', v_pkg.id, 'table_id', v_table.id), p_actor
    );
  end if;

  loop
    v_ref := 'VIP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.vvip_bookings where tenant_id = v_pkg.tenant_id and reference = v_ref);
  end loop;

  insert into public.vvip_bookings (
    id, tenant_id, package_id, table_id, customer_id, reference, status, price_paid, price_total, balance_due, balance_due_at,
    tab_credit_issued, tab_balance, payment_method, wallet_ledger_id, notes, idempotency_key, created_by
  ) values (
    v_id, v_pkg.tenant_id, v_pkg.id, v_table.id, p_customer_id, v_ref, 'confirmed', v_charge, v_price, v_balance, v_due,
    v_pkg.tab_credit, 0, v_method, v_ledger.id, nullif(btrim(coalesce(p_notes, '')), ''), p_idempotency_key, p_actor
  ) returning * into v_b;

  if v_charge > 0 and v_method in ('wallet', 'cash', 'card', 'eft') then
    insert into public.vvip_booking_payments (tenant_id, booking_id, amount, method, kind, wallet_ledger_id, created_by)
    values (v_pkg.tenant_id, v_id, v_charge, v_method, case when v_balance > 0 then 'deposit' else 'full' end, v_ledger.id, p_actor);
  end if;

  if v_pkg.tab_credit > 0 then
    perform public._vvip_tab_post(
      v_id, 'credit', 'opening', v_pkg.tab_credit, 'Tab credit included with ' || v_pkg.name,
      case when p_idempotency_key is not null then 'vvip-open:' || p_idempotency_key end,
      'vvip_booking', v_id, '{}'::jsonb, p_actor
    );
    select * into v_b from public.vvip_bookings where id = v_id;
  end if;

  perform set_config('app.vvip_post', '', true);
  return v_b;
end $function$;
revoke all on function public._vvip_issue_booking(uuid, uuid, uuid, text, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public._vvip_issue_booking(uuid, uuid, uuid, text, uuid, text, text, boolean) to service_role;

-- Staff booking: optional deposit.
drop function if exists public.vvip_book_table(uuid, uuid, uuid, text, text, text);
create or replace function public.vvip_book_table(
  p_package_id uuid, p_customer_id uuid, p_table_id uuid default null, p_payment_method text default 'cash',
  p_notes text default null, p_idempotency_key text default null, p_deposit boolean default false)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pkg public.vvip_packages;
  v_existing public.vvip_bookings;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_pkg from public.vvip_packages where id = p_package_id;
  if not found then raise exception 'Package not found'; end if;
  if not public.tenant_has_module(v_pkg.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_pkg.tenant_id, 'vvip.operate') then raise exception 'Not authorized'; end if;
  if p_payment_method not in ('cash', 'card', 'eft', 'wallet', 'complimentary') then raise exception 'Invalid payment method'; end if;
  if p_payment_method = 'complimentary' and not public.user_has_permission(v_pkg.tenant_id, 'vvip.manage') then
    raise exception 'Only VVIP managers can give a table away';
  end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.vvip_bookings
    where tenant_id = v_pkg.tenant_id and idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  if not exists (select 1 from public.tenant_customers where id = p_customer_id and tenant_id = v_pkg.tenant_id and status = 'active') then
    raise exception 'Customer not found';
  end if;

  if p_payment_method = 'wallet' and not (
       public.user_has_permission(v_pkg.tenant_id, 'wallet.operate') or public.user_has_permission(v_pkg.tenant_id, 'wallet.manage')) then
    raise exception 'Not authorized to charge customer wallets';
  end if;

  return public._vvip_issue_booking(p_package_id, p_table_id, p_customer_id, p_payment_method, auth.uid(), p_notes, p_idempotency_key,
                                    coalesce(p_deposit, false) and p_payment_method <> 'complimentary');
end $function$;
revoke all on function public.vvip_book_table(uuid, uuid, uuid, text, text, text, boolean) from public, anon;
grant execute on function public.vvip_book_table(uuid, uuid, uuid, text, text, text, boolean) to authenticated, service_role;

-- WhatsApp Passport purchase: optional deposit.
drop function if exists public.vvip_purchase_table_whatsapp(uuid, uuid, uuid, text, uuid);
create or replace function public.vvip_purchase_table_whatsapp(
  p_tenant_id uuid, p_customer_id uuid, p_package_id uuid, p_idempotency_key text default null,
  p_table_id uuid default null, p_deposit boolean default false)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pkg public.vvip_packages;
  v_event public.events;
  v_cust public.tenant_customers;
  v_wallet public.wallets;
  v_existing public.vvip_bookings;
  v_charge numeric(12,2);
  v_plan record;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  if not public.tenant_has_module(p_tenant_id, 'events') or not public.tenant_has_module(p_tenant_id, 'vvip') then
    raise exception 'Tables are not enabled for this venue';
  end if;

  select * into v_pkg from public.vvip_packages where id = p_package_id and tenant_id = p_tenant_id;
  if not found then raise exception 'Package not found'; end if;
  select * into v_event from public.events where id = v_pkg.event_id;

  select * into v_cust from public.tenant_customers where id = p_customer_id and tenant_id = p_tenant_id and status = 'active';
  if not found then raise exception 'Customer not found'; end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.vvip_bookings
    where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key and customer_id = v_cust.id;
    if found then return v_existing; end if;
  end if;

  v_charge := v_pkg.price;
  if p_deposit and v_pkg.price > 0 then
    select * into v_plan from public._vvip_deposit_plan(p_tenant_id, v_event.start_time, v_pkg.price);
    if v_plan.deposit is null then raise exception 'The payment terms changed. Please start again'; end if;
    v_charge := v_plan.deposit;
  end if;

  if v_charge > 0 then
    if not public.tenant_has_module(p_tenant_id, 'wallet') then raise exception 'Passport is not enabled for this venue'; end if;
    select * into v_wallet from public.wallets where tenant_id = p_tenant_id and customer_id = v_cust.id;
    if not found or v_wallet.status <> 'active' then raise exception 'Your Passport can''t be used right now'; end if;
    if v_wallet.balance < v_charge then raise exception 'Your Passport balance is too low for this purchase'; end if;
  end if;

  return public._vvip_issue_booking(v_pkg.id, p_table_id, v_cust.id, 'wallet', null, null, p_idempotency_key, coalesce(p_deposit, false));
end $function$;
revoke all on function public.vvip_purchase_table_whatsapp(uuid, uuid, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.vvip_purchase_table_whatsapp(uuid, uuid, uuid, text, uuid, boolean) to service_role;

-- Card webhook: the amount paid must match the deposit (or the price) as it stands now.
create or replace function public.vvip_fulfil_card_booking_whatsapp(p_payment_id uuid, p_provider_reference text default null)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pay public.tenant_payments;
  v_pkg public.vvip_packages;
  v_event public.events;
  v_cust public.tenant_customers;
  v_booking public.vvip_bookings;
  v_table_id uuid;
  v_deposit boolean;
  v_expected numeric(12,2);
  v_plan record;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;

  select * into v_pay from public.tenant_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_pay.purpose <> 'vvip_booking' then raise exception 'Not a table payment'; end if;

  if v_pay.metadata ? 'booking_id' then
    select * into v_booking from public.vvip_bookings where id = (v_pay.metadata->>'booking_id')::uuid;
    return v_booking;
  end if;

  select * into v_pkg from public.vvip_packages
  where id = (v_pay.metadata->>'package_id')::uuid and tenant_id = v_pay.tenant_id for update;
  if not found then raise exception 'Package not found'; end if;
  select * into v_event from public.events where id = v_pkg.event_id;
  select * into v_cust from public.tenant_customers
  where id = (v_pay.metadata->>'customer_id')::uuid and tenant_id = v_pay.tenant_id;
  if not found then raise exception 'Customer not found'; end if;

  v_deposit := coalesce(v_pay.metadata->>'deposit', '') = 'true';
  v_expected := round(v_pkg.price, 2);
  if v_deposit then
    select * into v_plan from public._vvip_deposit_plan(v_pkg.tenant_id, v_event.start_time, v_pkg.price);
    if v_plan.deposit is null then raise exception 'price_changed'; end if;
    v_expected := v_plan.deposit;
  end if;
  if v_expected <> v_pay.amount then raise exception 'price_changed'; end if;

  v_table_id := nullif(v_pay.metadata->>'table_id', '')::uuid;
  if v_table_id is not null and (
       not exists (select 1 from public.vvip_tables t where t.id = v_table_id and t.package_id = v_pkg.id)
       or exists (select 1 from public.vvip_bookings b where b.table_id = v_table_id and b.status not in ('cancelled', 'no_show'))
     ) then
    v_table_id := null;
  end if;

  v_booking := public._vvip_issue_booking(v_pkg.id, v_table_id, v_cust.id, 'card', null,
    case when v_deposit then 'Deposit paid by card' else 'Paid by card' end, 'card-' || p_payment_id::text, v_deposit);

  update public.tenant_payments
     set metadata = metadata || jsonb_build_object('booking_id', v_booking.id, 'provider_reference', p_provider_reference),
         updated_at = now()
   where id = p_payment_id;
  return v_booking;
end $function$;

-- Card payments for a table balance get their own purpose.
alter table public.tenant_payments drop constraint if exists tenant_payments_purpose_check;
alter table public.tenant_payments add constraint tenant_payments_purpose_check check (
  purpose = any (array['wallet_topup', 'event_order', 'shisha_request', 'order_payment', 'booking_payment', 'vvip_booking', 'vvip_balance']));

-- 7) Paying the balance -------------------------------------------------------------------------
create or replace function public._vvip_apply_balance(p_booking_id uuid, p_method text, p_actor uuid)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_wallet public.wallets;
  v_ledger public.wallet_ledger;
  v_amount numeric(12,2);
begin
  select * into v_b from public.vvip_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_b.balance_due <= 0 then return v_b; end if;       -- already paid: a double tap changes nothing
  if v_b.status not in ('confirmed', 'checked_in', 'seated') then
    raise exception 'This booking is % so a balance can''t be paid', replace(v_b.status, '_', ' ');
  end if;
  v_amount := v_b.balance_due;

  if p_method = 'wallet' then
    v_wallet := public.wallet_get_or_create(v_b.tenant_id, v_b.customer_id);
    v_ledger := public._wallet_post(
      v_wallet.id, 'debit', 'purchase', v_amount, 'vvip_booking', v_b.id,
      'VVIP table balance: ' || v_b.reference, 'vvip-balance:' || v_b.id::text,
      jsonb_build_object('booking_id', v_b.id), p_actor);
  end if;

  perform set_config('app.vvip_post', '1', true);
  perform set_config('app.vvip_balance', '1', true);
  update public.vvip_bookings set price_paid = price_paid + v_amount, balance_due = 0, balance_due_at = null
   where id = v_b.id returning * into v_b;
  perform set_config('app.vvip_post', '', true);
  perform set_config('app.vvip_balance', '', true);

  insert into public.vvip_booking_payments (tenant_id, booking_id, amount, method, kind, wallet_ledger_id, created_by)
  values (v_b.tenant_id, v_b.id, v_amount, p_method, 'balance', v_ledger.id, p_actor);
  return v_b;
end $function$;
revoke all on function public._vvip_apply_balance(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public._vvip_apply_balance(uuid, text, uuid) to service_role;

-- Staff: take the balance at the door or by phone.
create or replace function public.vvip_collect_balance(p_booking_id uuid, p_method text)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare v_b public.vvip_bookings;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_b from public.vvip_bookings where id = p_booking_id;
  if not found then raise exception 'Booking not found'; end if;
  if not public.tenant_has_module(v_b.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_b.tenant_id, 'vvip.operate') then raise exception 'Not authorized'; end if;
  if p_method not in ('cash', 'card', 'eft', 'wallet') then raise exception 'Invalid payment method'; end if;
  if p_method = 'wallet' and not (
       public.user_has_permission(v_b.tenant_id, 'wallet.operate') or public.user_has_permission(v_b.tenant_id, 'wallet.manage')) then
    raise exception 'Not authorized to charge customer wallets';
  end if;
  return public._vvip_apply_balance(p_booking_id, p_method, auth.uid());
end $function$;
revoke all on function public.vvip_collect_balance(uuid, text) from public, anon;
grant execute on function public.vvip_collect_balance(uuid, text) to authenticated, service_role;

-- WhatsApp: the customer pays their own balance from the Passport.
create or replace function public.vvip_pay_balance_whatsapp(p_tenant_id uuid, p_customer_id uuid, p_booking_id uuid)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_wallet public.wallets;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select * into v_b from public.vvip_bookings where id = p_booking_id and tenant_id = p_tenant_id and customer_id = p_customer_id;
  if not found then raise exception 'Booking not found'; end if;
  if v_b.balance_due > 0 then
    if not public.tenant_has_module(p_tenant_id, 'wallet') then raise exception 'Passport is not enabled for this venue'; end if;
    select * into v_wallet from public.wallets where tenant_id = p_tenant_id and customer_id = p_customer_id;
    if not found or v_wallet.status <> 'active' then raise exception 'Your Passport can''t be used right now'; end if;
    if v_wallet.balance < v_b.balance_due then raise exception 'Your Passport balance is too low for this payment'; end if;
  end if;
  return public._vvip_apply_balance(p_booking_id, 'wallet', null);
end $function$;
revoke all on function public.vvip_pay_balance_whatsapp(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.vvip_pay_balance_whatsapp(uuid, uuid, uuid) to service_role;

-- Card webhook for a balance payment (purpose 'vvip_balance').
create or replace function public.vvip_fulfil_card_balance_whatsapp(p_payment_id uuid, p_provider_reference text default null)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pay public.tenant_payments;
  v_b public.vvip_bookings;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select * into v_pay from public.tenant_payments where id = p_payment_id for update;
  if not found then raise exception 'Payment not found'; end if;
  if v_pay.purpose <> 'vvip_balance' then raise exception 'Not a balance payment'; end if;

  select * into v_b from public.vvip_bookings
  where id = (v_pay.metadata->>'booking_id')::uuid and tenant_id = v_pay.tenant_id
    and customer_id = (v_pay.metadata->>'customer_id')::uuid
  for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_pay.metadata ? 'balance_applied' then return v_b; end if;

  if v_b.status not in ('confirmed', 'checked_in', 'seated') or v_b.balance_due <= 0 then
    raise exception 'Nothing left to pay on this table';
  end if;
  if v_b.balance_due <> v_pay.amount then raise exception 'price_changed'; end if;

  v_b := public._vvip_apply_balance(v_b.id, 'card', null);
  update public.tenant_payments
     set metadata = metadata || jsonb_build_object('balance_applied', true, 'provider_reference', p_provider_reference),
         updated_at = now()
   where id = p_payment_id;
  return v_b;
end $function$;
revoke all on function public.vvip_fulfil_card_balance_whatsapp(uuid, text) from public, anon, authenticated;
grant execute on function public.vvip_fulfil_card_balance_whatsapp(uuid, text) to service_role;

-- 8) Cancelling: one routine, used by staff, by the cancel-event flow and by the auto-release -
create or replace function public._vvip_cancel_internal(p_booking_id uuid, p_refund boolean, p_reason text, p_actor uuid)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_wallet public.wallets;
  v_wallet_part numeric(12,2) := 0;
  v_manual_part numeric(12,2) := 0;
  v_method text;
begin
  select * into v_b from public.vvip_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_b.status not in ('confirmed', 'checked_in') then
    raise exception 'Only bookings that haven''t been seated can be cancelled';
  end if;
  if exists (select 1 from public.vvip_tab_ledger where booking_id = v_b.id and entry_type <> 'opening') then
    raise exception 'This tab has activity, so the booking can''t be cancelled. Settle the tab first';
  end if;

  perform set_config('app.vvip_post', '1', true);

  if v_b.tab_balance > 0 then
    perform public._vvip_tab_post(v_b.id, 'debit', 'adjustment', v_b.tab_balance,
      'Booking cancelled: included tab credit removed', 'vvip-cancel:' || v_b.id::text,
      'vvip_booking', v_b.id, '{}'::jsonb, p_actor);
  end if;

  if p_refund and v_b.price_paid > 0 then
    -- Each part goes back the way it came in: Passport money to the Passport, the rest is paid out by hand.
    select coalesce(sum(amount), 0) into v_wallet_part from public.vvip_booking_payments where booking_id = v_b.id and method = 'wallet';
    v_wallet_part := least(v_wallet_part, v_b.price_paid);
    v_manual_part := v_b.price_paid - v_wallet_part;
    if v_wallet_part > 0 then
      select * into v_wallet from public.wallets where tenant_id = v_b.tenant_id and customer_id = v_b.customer_id;
      if not found then raise exception 'Customer wallet not found'; end if;
      perform public._wallet_post(v_wallet.id, 'credit', 'refund', v_wallet_part,
        'vvip_booking', v_b.id, 'VVIP table refund: ' || v_b.reference,
        'vvip-refund:' || v_b.id::text, jsonb_build_object('booking_id', v_b.id), p_actor);
    end if;
    v_method := case when v_manual_part > 0 then 'manual' else 'wallet' end;
  end if;

  -- The tab and wallet routines above clear the flag when they finish, so raise it again for this update.
  perform set_config('app.vvip_post', '1', true);
  update public.vvip_bookings set
    status = 'cancelled', cancelled_at = now(),
    cancel_reason = nullif(btrim(coalesce(p_reason, '')), ''),
    refunded_amount = v_wallet_part + v_manual_part, refund_method = v_method, refunded_manual = v_manual_part,
    balance_due = 0, balance_due_at = null
  where id = v_b.id
  returning * into v_b;

  perform set_config('app.vvip_post', '', true);
  return v_b;
end $function$;
revoke all on function public._vvip_cancel_internal(uuid, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public._vvip_cancel_internal(uuid, boolean, text, uuid) to service_role;

create or replace function public.vvip_cancel_booking(p_booking_id uuid, p_refund boolean default true, p_reason text default null)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare v_b public.vvip_bookings;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_b from public.vvip_bookings where id = p_booking_id;
  if not found then raise exception 'Booking not found'; end if;
  if not public.tenant_has_module(v_b.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_b.tenant_id, 'vvip.manage') then raise exception 'Not authorized'; end if;
  return public._vvip_cancel_internal(p_booking_id, p_refund, p_reason, auth.uid());
end $function$;

-- Tables whose balance wasn't paid by the deadline go back on sale. Run by pg_cron every 5 minutes.
create or replace function public.vvip_release_unpaid_tables()
returns integer
language plpgsql security definer set search_path to 'public'
as $function$
declare
  r record;
  v_forfeit boolean;
  v_n integer := 0;
begin
  for r in
    select b.id, b.tenant_id from public.vvip_bookings b
    where b.status = 'confirmed' and b.balance_due > 0 and b.balance_due_at is not null and b.balance_due_at <= now()
    order by b.balance_due_at
    limit 200
  loop
    begin
      select coalesce(forfeit_deposit, true) into v_forfeit from public.tenant_event_settings where tenant_id = r.tenant_id;
      perform public._vvip_cancel_internal(r.id, not coalesce(v_forfeit, true), 'Balance not paid in time', null);
      v_n := v_n + 1;
    exception when others then
      raise warning 'vvip_release_unpaid_tables: booking % not released: %', r.id, sqlerrm;
    end;
  end loop;
  return v_n;
end $function$;
revoke all on function public.vvip_release_unpaid_tables() from public, anon, authenticated;
grant execute on function public.vvip_release_unpaid_tables() to service_role;

do $cron$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('vvip-release-unpaid-tables', '*/5 * * * *', 'select public.vvip_release_unpaid_tables()');
  else
    raise notice 'pg_cron is not installed: schedule public.vvip_release_unpaid_tables() to run every 5 minutes some other way.';
  end if;
end
$cron$;

-- 9) The door: nobody is seated, and no tab is spent, while a balance is owed -----------------
create or replace function public.vvip_set_booking_status(p_booking_id uuid, p_status text, p_note text default null)
returns public.vvip_bookings
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_ok boolean;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_b from public.vvip_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if not public.tenant_has_module(v_b.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_b.tenant_id, 'vvip.operate') then raise exception 'Not authorized'; end if;
  if p_status = v_b.status then return v_b; end if;

  v_ok := (v_b.status = 'confirmed'  and p_status in ('checked_in', 'no_show'))
       or (v_b.status = 'checked_in' and p_status in ('seated', 'completed'))
       or (v_b.status = 'seated'     and p_status = 'completed');
  if not v_ok then
    raise exception 'A booking that is % can''t be marked %', replace(v_b.status, '_', ' '), replace(p_status, '_', ' ');
  end if;
  if p_status in ('checked_in', 'seated') and v_b.balance_due > 0 then
    raise exception 'Collect the table balance of R% first', v_b.balance_due;
  end if;

  update public.vvip_bookings set
    status = p_status,
    checked_in_at = case when p_status = 'checked_in' then now() else checked_in_at end,
    checked_in_by = case when p_status = 'checked_in' then auth.uid() else checked_in_by end,
    seated_at = case when p_status = 'seated' then now() else seated_at end,
    seated_by = case when p_status = 'seated' then auth.uid() else seated_by end,
    completed_at = case when p_status = 'completed' then now() else completed_at end,
    notes = case when nullif(btrim(coalesce(p_note, '')), '') is null then notes
                 else coalesce(notes || E'\n', '') || btrim(p_note) end
  where id = v_b.id
  returning * into v_b;
  return v_b;
end $function$;

create or replace function public._vvip_tab_post(p_booking_id uuid, p_direction text, p_entry_type text, p_amount numeric,
  p_description text default null, p_idempotency_key text default null, p_reference_type text default null,
  p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb, p_actor uuid default auth.uid())
returns public.vvip_tab_ledger
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_existing public.vvip_tab_ledger;
  v_new numeric(12,2);
  v_row public.vvip_tab_ledger;
begin
  if p_direction not in ('credit', 'debit') then raise exception 'Invalid direction'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  p_amount := round(p_amount, 2);
  if p_amount <= 0 then raise exception 'Amount must be positive'; end if;

  select * into v_b from public.vvip_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;

  if p_idempotency_key is not null then
    select * into v_existing from public.vvip_tab_ledger
    where tenant_id = v_b.tenant_id and idempotency_key = p_idempotency_key;
    if found then
      if v_existing.booking_id <> p_booking_id or v_existing.amount <> p_amount or v_existing.direction <> p_direction then
        raise exception 'Idempotency key was already used for a different operation';
      end if;
      return v_existing;
    end if;
  end if;

  if v_b.status = 'cancelled' then raise exception 'This booking was cancelled'; end if;
  if p_entry_type in ('spend', 'topup') and v_b.status not in ('confirmed', 'checked_in', 'seated') then
    raise exception 'This tab is closed';
  end if;
  if p_entry_type = 'spend' and v_b.balance_due > 0 then
    raise exception 'Collect the table balance of R% before spending on this tab', v_b.balance_due;
  end if;

  if p_direction = 'debit' then
    v_new := v_b.tab_balance - p_amount;
    if v_new < 0 then raise exception 'Insufficient tab balance'; end if;
  else
    v_new := v_b.tab_balance + p_amount;
  end if;

  perform set_config('app.vvip_post', '1', true);
  update public.vvip_bookings set tab_balance = v_new where id = p_booking_id;
  insert into public.vvip_tab_ledger (
    tenant_id, booking_id, direction, entry_type, amount, balance_after,
    description, reference_type, reference_id, idempotency_key, metadata, created_by
  ) values (
    v_b.tenant_id, p_booking_id, p_direction, p_entry_type, p_amount, v_new,
    p_description, p_reference_type, p_reference_id, p_idempotency_key, coalesce(p_metadata, '{}'::jsonb), p_actor
  ) returning * into v_row;
  perform set_config('app.vvip_post', '', true);
  return v_row;
end $function$;

-- 10) Guest passes ----------------------------------------------------------------------------
-- The host's own seat is the booking QR; a table of N seats has N-1 guest passes, made the first time they're asked for.
create or replace function public.vvip_guest_passes_whatsapp(p_tenant_id uuid, p_customer_id uuid, p_booking_id uuid)
returns table(seat_no integer, qr_token uuid, status text, reference text, table_label text, package_name text,
              event_name text, event_start timestamptz, seats integer)
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_b public.vvip_bookings;
  v_pkg public.vvip_packages;
  v_label text;
  v_event public.events;
  v_on boolean;
  i integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select coalesce(guest_passes_enabled, false) into v_on from public.tenant_event_settings where tenant_id = p_tenant_id;
  if not coalesce(v_on, false) then raise exception 'Guest passes are not switched on for this venue'; end if;

  select * into v_b from public.vvip_bookings
  where id = p_booking_id and tenant_id = p_tenant_id and customer_id = p_customer_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_b.status not in ('confirmed', 'checked_in', 'seated') then raise exception 'This booking is no longer active'; end if;

  select * into v_pkg from public.vvip_packages where id = v_b.package_id;
  select * into v_event from public.events where id = v_pkg.event_id;
  select label into v_label from public.vvip_tables where id = v_b.table_id;

  for i in 2 .. greatest(v_pkg.seats_per_table, 1) loop
    insert into public.vvip_guest_passes (tenant_id, booking_id, seat_no) values (p_tenant_id, v_b.id, i)
    on conflict on constraint vvip_guest_passes_booking_id_seat_no_key do nothing;
  end loop;

  return query
    select g.seat_no, g.qr_token, g.status, v_b.reference, v_label, v_pkg.name, v_event.name, v_event.start_time, v_pkg.seats_per_table
    from public.vvip_guest_passes g where g.booking_id = v_b.id order by g.seat_no;
end $function$;
revoke all on function public.vvip_guest_passes_whatsapp(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.vvip_guest_passes_whatsapp(uuid, uuid, uuid) to service_role;

-- Door staff: scan one guest in. {found:false} when the code isn't a guest pass (so the caller can try the booking QR).
create or replace function public.vvip_check_in_guest(p_code text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
declare
  g public.vvip_guest_passes;
  v_b public.vvip_bookings;
  v_pkg public.vvip_packages;
  v_label text;
  v_name text;
  v_in integer;
  v_total integer;
  v_already boolean := false;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if p_code is null or p_code !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('found', false);
  end if;
  select * into g from public.vvip_guest_passes where qr_token = p_code::uuid for update;
  if not found then return jsonb_build_object('found', false); end if;

  if not public.tenant_has_module(g.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(g.tenant_id, 'vvip.operate') then raise exception 'Not authorized'; end if;

  select * into v_b from public.vvip_bookings where id = g.booking_id;
  if v_b.status in ('cancelled', 'no_show') then raise exception '% was %. Don''t let them in', v_b.reference, replace(v_b.status, '_', ' '); end if;
  if v_b.status = 'completed' then raise exception '% is already finished', v_b.reference; end if;
  if v_b.balance_due > 0 then raise exception 'Collect the table balance of R% before admitting guests', v_b.balance_due; end if;

  if g.status = 'checked_in' then
    v_already := true;
  else
    update public.vvip_guest_passes set status = 'checked_in', checked_in_at = now(), checked_in_by = auth.uid() where id = g.id;
  end if;

  select * into v_pkg from public.vvip_packages where id = v_b.package_id;
  select label into v_label from public.vvip_tables where id = v_b.table_id;
  select full_name into v_name from public.tenant_customers where id = v_b.customer_id;
  select count(*) filter (where status = 'checked_in'), count(*) into v_in, v_total from public.vvip_guest_passes where booking_id = g.booking_id;

  return jsonb_build_object('found', true, 'already', v_already, 'seat_no', g.seat_no, 'reference', v_b.reference,
    'table_label', v_label, 'package_name', v_pkg.name, 'host', v_name, 'guests_in', v_in, 'guests_total', v_total,
    'booking_id', v_b.id);
end $function$;
revoke all on function public.vvip_check_in_guest(text) from public, anon;
grant execute on function public.vvip_check_in_guest(text) to authenticated, service_role;
