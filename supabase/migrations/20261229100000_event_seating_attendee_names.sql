-- Events: reserved seating and attendee names. Both are opt-in twice over:
--   1. the shop switches the feature on (Event settings), then
--   2. each event switches it on (Event form).
-- Shops and events that don't use them see nothing and sell tickets exactly as before.
-- Run after 20261228110000_vvip_guest_passes_deposits.sql.

-- 1) Switches ---------------------------------------------------------------------------------
alter table public.tenant_event_settings
  add column if not exists seating_enabled         boolean not null default false,
  add column if not exists attendee_names_enabled  boolean not null default false;

alter table public.events
  add column if not exists reserved_seating       boolean not null default false,
  add column if not exists collect_attendee_names boolean not null default false;

-- 2) Seats --------------------------------------------------------------------------------------
-- One row per seat. A ticket type is a "section": its seats are its stock.
create table if not exists public.event_seats (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  event_id       uuid not null references public.events(id) on delete cascade,
  ticket_type_id uuid not null references public.event_ticket_types(id) on delete cascade,
  row_no         integer not null check (row_no >= 1),
  seat_no        integer not null check (seat_no >= 1),
  row_label      text not null,
  seat_label     text not null,
  blocked        boolean not null default false,   -- unsellable: restricted view, staff seat, broken chair
  created_at     timestamptz not null default now(),
  unique (ticket_type_id, row_no, seat_no)
);
create index if not exists event_seats_event_idx on public.event_seats (event_id);
alter table public.event_seats enable row level security;
revoke all on public.event_seats from anon, authenticated;
grant select on public.event_seats to authenticated;
drop policy if exists event_seats_select on public.event_seats;
create policy event_seats_select on public.event_seats for select
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'events.view'));

-- Seats held while a customer pays by card (15 minutes). Server only.
create table if not exists public.event_seat_holds (
  seat_id    uuid primary key references public.event_seats(id) on delete cascade,
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  hold_key   text not null,
  expires_at timestamptz not null
);
alter table public.event_seat_holds enable row level security;
revoke all on public.event_seat_holds from anon, authenticated;

-- A section (ticket type) that has a seat map. Its capacity then follows the seats, not the Event form.
alter table public.event_ticket_types add column if not exists seated boolean not null default false;

-- 3) Tickets carry their seat and holder -------------------------------------------------------
alter table public.event_tickets
  add column if not exists holder_name text,
  add column if not exists seat_id     uuid references public.event_seats(id),
  add column if not exists seat_label  text;
-- A seat can only be on one live ticket. Cancelled and refunded tickets free it.
create unique index if not exists event_tickets_live_seat_idx on public.event_tickets (seat_id)
  where seat_id is not null and status in ('issued', 'used');

-- 4) Picking seats ---------------------------------------------------------------------------------
create or replace function public._event_free_seats(p_ticket_type_id uuid, p_hold_key text default null)
returns table(id uuid, row_no integer, seat_no integer)
language sql stable security definer set search_path to 'public'
as $function$
  select s.id, s.row_no, s.seat_no
  from public.event_seats s
  where s.ticket_type_id = p_ticket_type_id and not s.blocked
    and not exists (select 1 from public.event_tickets t where t.seat_id = s.id and t.status in ('issued', 'used'))
    and not exists (select 1 from public.event_seat_holds h
                    where h.seat_id = s.id and h.expires_at > now() and h.hold_key is distinct from p_hold_key)
$function$;

-- Best available: the front-most row with p_qty seats side by side (centred in that run);
-- otherwise the front-most free seats, even if apart. null = not enough seats.
create or replace function public._event_best_seats(p_ticket_type_id uuid, p_qty integer, p_hold_key text default null)
returns uuid[]
language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  r record;
  v_start integer;
  v_ids uuid[];
begin
  for r in
    select x.row_no, array_agg(x.id order by x.seat_no) as ids
    from (
      select f.id, f.row_no, f.seat_no,
             f.seat_no - row_number() over (partition by f.row_no order by f.seat_no) as grp
      from public._event_free_seats(p_ticket_type_id, p_hold_key) f
    ) x
    group by x.row_no, x.grp
    having count(*) >= p_qty
    order by x.row_no, min(x.seat_no)
    limit 1
  loop
    v_start := (cardinality(r.ids) - p_qty) / 2;
    return r.ids[v_start + 1 : v_start + p_qty];
  end loop;

  select array_agg(q.id order by q.row_no, q.seat_no) into v_ids
  from (select f.id, f.row_no, f.seat_no from public._event_free_seats(p_ticket_type_id, p_hold_key) f
        order by f.row_no, f.seat_no limit p_qty) q;
  if v_ids is null or cardinality(v_ids) < p_qty then return null; end if;
  return v_ids;
end $function$;

-- On every order: decide the seats. Callers may pre-select them (app.event_seat_choice, set by the
-- seated purchase functions below); everyone else gets best available. Runs inside the order's own
-- transaction, so the payment and the seats succeed or fail together.
create or replace function public.event_orders_seats()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_seated boolean;
  v_choice text := nullif(current_setting('app.event_seat_choice', true), '');
  v_key text := nullif(current_setting('app.event_hold_key', true), '');
  v_ids uuid[];
  v_free integer;
begin
  perform set_config('app.event_seat_ids', '', true);
  perform set_config('app.event_seat_idx', '0', true);
  perform set_config('app.event_seat_choice', '', true);

  select e.reserved_seating and exists (select 1 from public.event_seats s where s.ticket_type_id = new.ticket_type_id)
    into v_seated from public.events e where e.id = new.event_id;
  if not coalesce(v_seated, false) then return new; end if;

  if v_choice is not null then
    v_ids := string_to_array(v_choice, ',')::uuid[];
    if cardinality(v_ids) <> new.quantity then raise exception 'Choose % seat(s)', new.quantity; end if;
    if (select count(distinct x) from unnest(v_ids) x) <> new.quantity then raise exception 'Choose different seats'; end if;
    select count(*) into v_free from public._event_free_seats(new.ticket_type_id, v_key) f where f.id = any (v_ids);
    if v_free <> new.quantity then raise exception 'Those seats were just taken'; end if;
  else
    v_ids := public._event_best_seats(new.ticket_type_id, new.quantity, v_key);
    if v_ids is null then raise exception 'Not enough seats left in this section'; end if;
  end if;

  perform set_config('app.event_seat_ids', array_to_string(v_ids, ','), true);
  return new;
end $function$;

drop trigger if exists event_orders_seats on public.event_orders;
create trigger event_orders_seats before insert on public.event_orders
  for each row execute function public.event_orders_seats();

create or replace function public.event_tickets_seat()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_ids text[] := string_to_array(nullif(current_setting('app.event_seat_ids', true), ''), ',');
  v_idx integer := coalesce(nullif(current_setting('app.event_seat_idx', true), ''), '0')::integer;
  v_seat public.event_seats;
begin
  if v_ids is null then return new; end if;
  if v_idx >= cardinality(v_ids) then raise exception 'No seat left for this ticket'; end if;
  select * into v_seat from public.event_seats where id = v_ids[v_idx + 1]::uuid;
  new.seat_id := v_seat.id;
  new.seat_label := 'Row ' || v_seat.row_label || ' · Seat ' || v_seat.seat_label;
  perform set_config('app.event_seat_idx', (v_idx + 1)::text, true);
  delete from public.event_seat_holds where seat_id = v_seat.id;
  return new;
end $function$;

drop trigger if exists event_tickets_seat on public.event_tickets;
create trigger event_tickets_seat before insert on public.event_tickets
  for each row execute function public.event_tickets_seat();

-- 5) WhatsApp: availability, holds and seated purchases ----------------------------------------------
create or replace function public.event_seat_availability_whatsapp(p_tenant_id uuid, p_ticket_type_id uuid)
returns table(seat_id uuid, row_no integer, row_label text, seat_no integer, seat_label text, available boolean)
language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  return query
    select s.id, s.row_no, s.row_label, s.seat_no, s.seat_label,
           exists (select 1 from public._event_free_seats(p_ticket_type_id, null) f where f.id = s.id)
    from public.event_seats s
    join public.events e on e.id = s.event_id and e.reserved_seating
    where s.tenant_id = p_tenant_id and s.ticket_type_id = p_ticket_type_id and not s.blocked
    order by s.row_no, s.seat_no;
end $function$;
revoke all on function public.event_seat_availability_whatsapp(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_seat_availability_whatsapp(uuid, uuid) to service_role;

create or replace function public.event_hold_seats_whatsapp(p_tenant_id uuid, p_ticket_type_id uuid, p_seat_ids uuid[], p_hold_key text)
returns timestamptz
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_expires timestamptz := now() + interval '15 minutes';
  v_free integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  if p_hold_key is null or p_seat_ids is null or cardinality(p_seat_ids) = 0 then raise exception 'Choose your seats'; end if;
  perform 1 from public.event_ticket_types where id = p_ticket_type_id and tenant_id = p_tenant_id for update;  -- serialise with purchases
  delete from public.event_seat_holds where expires_at <= now() or hold_key = p_hold_key;
  select count(*) into v_free from public._event_free_seats(p_ticket_type_id, p_hold_key) f where f.id = any (p_seat_ids);
  if v_free <> cardinality(p_seat_ids) then raise exception 'Those seats were just taken'; end if;
  insert into public.event_seat_holds (seat_id, tenant_id, hold_key, expires_at)
  select x, p_tenant_id, p_hold_key, v_expires from unnest(p_seat_ids) x;
  return v_expires;
end $function$;
revoke all on function public.event_hold_seats_whatsapp(uuid, uuid, uuid[], text) from public, anon, authenticated;
grant execute on function public.event_hold_seats_whatsapp(uuid, uuid, uuid[], text) to service_role;

-- Passport purchase with the seats the customer saw.
create or replace function public.event_purchase_seated_whatsapp(
  p_tenant_id uuid, p_customer_id uuid, p_ticket_type_id uuid, p_quantity integer, p_seat_ids uuid[], p_idempotency_key text default null)
returns public.event_orders
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  perform set_config('app.event_seat_choice', coalesce(array_to_string(p_seat_ids, ','), ''), true);
  return public.event_purchase_ticket_whatsapp(p_tenant_id, p_customer_id, p_ticket_type_id, p_quantity, p_idempotency_key);
end $function$;
revoke all on function public.event_purchase_seated_whatsapp(uuid, uuid, uuid, integer, uuid[], text) from public, anon, authenticated;
grant execute on function public.event_purchase_seated_whatsapp(uuid, uuid, uuid, integer, uuid[], text) to service_role;

-- Card webhook: the seats held at checkout (metadata.seat_ids) go to the buyer; no seats in the payment = unchanged behaviour.
create or replace function public.event_fulfil_card_seated_whatsapp(p_payment_id uuid, p_provider_reference text default null)
returns public.event_orders
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_pay public.tenant_payments;
  v_ids text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select * into v_pay from public.tenant_payments where id = p_payment_id;
  if found and jsonb_typeof(v_pay.metadata->'seat_ids') = 'array' and not (v_pay.metadata ? 'order_id') then
    select string_agg(x, ',') into v_ids from jsonb_array_elements_text(v_pay.metadata->'seat_ids') x;
    perform set_config('app.event_seat_choice', coalesce(v_ids, ''), true);
    perform set_config('app.event_hold_key', coalesce(v_pay.metadata->>'seat_hold_key', ''), true);
  end if;
  return public.event_fulfil_card_order_whatsapp(p_payment_id, p_provider_reference);
end $function$;
revoke all on function public.event_fulfil_card_seated_whatsapp(uuid, text) from public, anon, authenticated;
grant execute on function public.event_fulfil_card_seated_whatsapp(uuid, text) to service_role;

-- 6) Staff: lay out a section, block seats ---------------------------------------------------------
create or replace function public._event_row_label(p_style text, p_n integer)
returns text language sql immutable as $$
  select case when p_style = 'numbers' then p_n::text
              when p_n <= 26 then chr(64 + p_n)
              else 'A' || chr(64 + p_n - 26) end
$$;

-- p_sections: [{"ticket_type_id": "...", "rows": 10, "seats_per_row": 20, "row_style": "letters"|"numbers"}]
-- rows = 0 removes a section's seating. Returns the number of seats created.
create or replace function public.event_save_seat_layout(p_event_id uuid, p_sections jsonb)
returns integer
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_event public.events;
  s jsonb;
  v_tier public.event_ticket_types;
  v_rows integer;
  v_per integer;
  v_style text;
  v_made integer := 0;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_event from public.events where id = p_event_id;
  if not found then raise exception 'Event not found'; end if;
  if not public.tenant_has_module(v_event.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_event.tenant_id, 'events.manage') then raise exception 'Not authorized'; end if;
  if not v_event.reserved_seating then raise exception 'Switch on reserved seating for this event first'; end if;
  if jsonb_typeof(p_sections) <> 'array' then raise exception 'Invalid layout'; end if;

  perform set_config('app.event_post', '1', true);
  for s in select * from jsonb_array_elements(p_sections) loop
    select * into v_tier from public.event_ticket_types
     where id = (s->>'ticket_type_id')::uuid and event_id = p_event_id for update;
    if not found then raise exception 'Section not found'; end if;
    v_rows := coalesce((s->>'rows')::integer, 0);
    v_per := coalesce((s->>'seats_per_row')::integer, 0);
    v_style := case when s->>'row_style' = 'numbers' then 'numbers' else 'letters' end;
    if v_rows < 0 or v_rows > 52 then raise exception 'A section can have 1 to 52 rows'; end if;
    if v_rows > 0 and (v_per < 1 or v_per > 100) then raise exception 'A row can have 1 to 100 seats'; end if;
    if v_rows * v_per > 5000 then raise exception 'A section can have at most 5000 seats'; end if;
    if v_tier.sold > 0 then
      raise exception 'Tickets were already sold for %. Cancel them before changing its seating', v_tier.name;
    end if;

    delete from public.event_seats where ticket_type_id = v_tier.id;
    if v_rows > 0 then
      insert into public.event_seats (tenant_id, event_id, ticket_type_id, row_no, seat_no, row_label, seat_label)
      select v_event.tenant_id, p_event_id, v_tier.id, r, c, public._event_row_label(v_style, r), c::text
      from generate_series(1, v_rows) r, generate_series(1, v_per) c;
      update public.event_ticket_types set capacity = v_rows * v_per, seated = true where id = v_tier.id;
      v_made := v_made + v_rows * v_per;
    else
      update public.event_ticket_types set seated = false where id = v_tier.id;
    end if;
  end loop;
  perform set_config('app.event_post', '', true);
  return v_made;
end $function$;
revoke all on function public.event_save_seat_layout(uuid, jsonb) from public, anon;
grant execute on function public.event_save_seat_layout(uuid, jsonb) to authenticated, service_role;

create or replace function public.event_set_seat_blocked(p_seat_id uuid, p_blocked boolean)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare v_seat public.event_seats;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_seat from public.event_seats where id = p_seat_id;
  if not found then raise exception 'Seat not found'; end if;
  if not public.tenant_has_module(v_seat.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_seat.tenant_id, 'events.manage') then raise exception 'Not authorized'; end if;
  perform 1 from public.event_ticket_types where id = v_seat.ticket_type_id for update;
  if p_blocked and exists (select 1 from public.event_tickets t where t.seat_id = v_seat.id and t.status in ('issued', 'used')) then
    raise exception 'That seat is sold. Cancel the ticket first';
  end if;
  perform set_config('app.event_post', '1', true);
  update public.event_seats set blocked = coalesce(p_blocked, false) where id = v_seat.id;
  update public.event_ticket_types set capacity = (select count(*) from public.event_seats where ticket_type_id = v_seat.ticket_type_id and not blocked)
   where id = v_seat.ticket_type_id;
  perform set_config('app.event_post', '', true);
end $function$;
revoke all on function public.event_set_seat_blocked(uuid, boolean) from public, anon;
grant execute on function public.event_set_seat_blocked(uuid, boolean) to authenticated, service_role;

-- 7) Attendee names -------------------------------------------------------------------------------
create or replace function public._event_clean_holder(p_name text)
returns text language plpgsql immutable as $$
declare v text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
begin
  if v is not null and (char_length(v) < 2 or char_length(v) > 80) then raise exception 'A name needs 2 to 80 characters'; end if;
  return v;
end $$;

-- Staff: set or clear the name on a ticket.
create or replace function public.event_set_ticket_holder(p_ticket_id uuid, p_name text)
returns public.event_tickets
language plpgsql security definer set search_path to 'public'
as $function$
declare v_t public.event_tickets;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_t from public.event_tickets where id = p_ticket_id for update;
  if not found then raise exception 'Ticket not found'; end if;
  if not public.tenant_has_module(v_t.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not (public.user_has_permission(v_t.tenant_id, 'tickets.manage') or public.user_has_permission(v_t.tenant_id, 'tickets.issue')) then
    raise exception 'Not authorized';
  end if;
  if v_t.status not in ('issued', 'used') then raise exception 'This ticket was cancelled'; end if;
  perform set_config('app.event_post', '1', true);
  update public.event_tickets set holder_name = public._event_clean_holder(p_name) where id = v_t.id returning * into v_t;
  perform set_config('app.event_post', '', true);
  return v_t;
end $function$;
revoke all on function public.event_set_ticket_holder(uuid, text) from public, anon;
grant execute on function public.event_set_ticket_holder(uuid, text) to authenticated, service_role;

-- WhatsApp: the customer names their own tickets (tickets bought by them, or issued to their number).
create or replace function public.event_set_ticket_holder_whatsapp(p_tenant_id uuid, p_customer_id uuid, p_ticket_id uuid, p_name text)
returns public.event_tickets
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_t public.event_tickets;
  v_phone text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  select phone into v_phone from public.tenant_customers where id = p_customer_id and tenant_id = p_tenant_id;
  select * into v_t from public.event_tickets where id = p_ticket_id and tenant_id = p_tenant_id for update;
  if not found or not (v_t.customer_id = p_customer_id or (v_phone is not null and v_t.customer_phone = v_phone)) then
    raise exception 'Ticket not found';
  end if;
  if v_t.status not in ('issued', 'used') then raise exception 'This ticket was cancelled'; end if;
  perform set_config('app.event_post', '1', true);
  update public.event_tickets set holder_name = public._event_clean_holder(p_name) where id = v_t.id returning * into v_t;
  perform set_config('app.event_post', '', true);
  return v_t;
end $function$;
revoke all on function public.event_set_ticket_holder_whatsapp(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.event_set_ticket_holder_whatsapp(uuid, uuid, uuid, text) to service_role;
