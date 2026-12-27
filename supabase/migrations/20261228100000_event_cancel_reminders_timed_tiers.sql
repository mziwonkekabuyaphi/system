-- Events: timed ticket tiers, event reminders (per-shop switch, OFF by default) and a send log
-- shared by reminders and cancellation notices. Run this BEFORE deploying the matching code.

-- 1) Timed tiers ----------------------------------------------------------------------------
alter table public.event_ticket_types
  add column if not exists sales_starts_at timestamptz,
  add column if not exists sales_ends_at   timestamptz;
alter table public.event_ticket_types drop constraint if exists event_ticket_types_sales_window_check;
alter table public.event_ticket_types add constraint event_ticket_types_sales_window_check
  check (sales_starts_at is null or sales_ends_at is null or sales_ends_at > sales_starts_at);

-- Checked on every order (WhatsApp Passport, card webhook, box office, app) by one trigger.
create or replace function public.event_orders_sales_window()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_type public.event_ticket_types;
  v_at   timestamptz := now();
begin
  if new.payment_method = 'complimentary' then return new; end if;
  select * into v_type from public.event_ticket_types where id = new.ticket_type_id;

  -- A card buyer is judged by when they STARTED paying, so a price closing mid-payment doesn't refund them.
  if new.channel = 'online' and new.payment_method = 'card' and new.idempotency_key like 'card-%' then
    select coalesce(min(created_at), v_at) into v_at from public.tenant_payments
     where tenant_id = new.tenant_id and id::text = substr(new.idempotency_key, 6);
  end if;

  if v_type.sales_starts_at is not null and v_at < v_type.sales_starts_at then
    raise exception 'Tickets are not on sale for this ticket type yet';
  end if;
  if v_type.sales_ends_at is not null and v_at >= v_type.sales_ends_at then
    raise exception 'Tickets are not on sale for this ticket type any more';
  end if;
  return new;
end $function$;

drop trigger if exists event_orders_sales_window on public.event_orders;
create trigger event_orders_sales_window before insert on public.event_orders
  for each row execute function public.event_orders_sales_window();

-- The WhatsApp quote refuses too, so nobody is sent to pay for a closed tier.
-- Body is the live function plus the two window checks.
create or replace function public.event_quote_whatsapp(p_tenant_id uuid, p_customer_id uuid, p_ticket_type_id uuid, p_quantity integer)
returns table(event_id uuid, event_name text, event_start timestamptz, ticket_type_id uuid, ticket_type_name text, unit_price numeric, total numeric, available integer, quantity integer)
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_type public.event_ticket_types;
  v_event public.events;
  v_cust public.tenant_customers;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  if not public.tenant_has_module(p_tenant_id, 'events') then
    raise exception 'Events are not enabled for this venue';
  end if;

  select * into v_type from public.event_ticket_types t where t.id = p_ticket_type_id and t.tenant_id = p_tenant_id;
  if not found then raise exception 'Invalid ticket type'; end if;
  select * into v_event from public.events e where e.id = v_type.event_id and e.tenant_id = p_tenant_id;
  if not found then raise exception 'Event not found'; end if;

  if v_event.status <> 'active' then raise exception 'Tickets are not on sale for this event'; end if;
  if not v_type.is_active then raise exception 'This ticket type is not on sale'; end if;
  if v_type.sales_starts_at is not null and now() < v_type.sales_starts_at then
    raise exception 'Tickets are not on sale for this ticket type yet';
  end if;
  if v_type.sales_ends_at is not null and now() >= v_type.sales_ends_at then
    raise exception 'Tickets are not on sale for this ticket type any more';
  end if;
  if v_event.end_time is not null and v_event.end_time < now() then raise exception 'This event has ended'; end if;

  select * into v_cust from public.tenant_customers c
  where c.id = p_customer_id and c.tenant_id = p_tenant_id and c.status = 'active';
  if not found then raise exception 'Customer not found'; end if;

  perform public._event_enforce_sales_rules(p_tenant_id, v_event, v_cust.id, p_quantity);

  if v_type.sold + p_quantity > v_type.capacity then
    raise exception 'Only % left', greatest(v_type.capacity - v_type.sold, 0);
  end if;

  return query select
    v_event.id, v_event.name, v_event.start_time,
    v_type.id, v_type.name,
    v_type.price, round(v_type.price * p_quantity, 2),
    greatest(v_type.capacity - v_type.sold, 0), p_quantity;
end
$function$;

-- 2) Reminder switch and optional approved template names -----------------------------------
alter table public.tenant_event_settings
  add column if not exists reminders_enabled boolean not null default false,
  add column if not exists reminder_template text,
  add column if not exists cancel_template   text,
  add column if not exists template_language text not null default 'en';

-- 3) One row per (event, kind, phone): nobody is messaged twice. Server only. ----------------
create table if not exists public.event_messages (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  event_id   uuid not null references public.events(id) on delete cascade,
  kind       text not null check (kind in ('reminder', 'cancelled')),
  phone      text not null,
  status     text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  updated_at timestamptz not null default now(),
  unique (event_id, kind, phone)
);
alter table public.event_messages enable row level security;
revoke all on public.event_messages from anon, authenticated;
