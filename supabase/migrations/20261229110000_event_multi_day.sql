-- Multi-day events.
-- An event is multi-day only when it has rows in event_days. Single-day events get none,
-- and every new rule below returns early for them.
begin;

-- ---------------------------------------------------------------- tables
create table public.event_days (
  id        uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  event_id  uuid not null,
  starts_at timestamptz not null,
  ends_at   timestamptz not null,
  label     text,
  capacity  integer not null check (capacity >= 0),
  sold      integer not null default 0,
  foreign key (event_id, tenant_id) references public.events(id, tenant_id) on delete cascade,
  unique (id, event_id),
  check (ends_at > starts_at and ends_at - starts_at <= interval '24 hours'),
  check (sold >= 0 and sold <= capacity)
);
create index event_days_event_idx on public.event_days (event_id, starts_at);

alter table public.event_ticket_types add column all_days boolean not null default true;

create table public.event_ticket_type_days (
  ticket_type_id uuid not null,
  day_id         uuid not null,
  event_id       uuid not null,
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  primary key (ticket_type_id, day_id),
  foreign key (ticket_type_id, event_id) references public.event_ticket_types(id, event_id) on delete cascade,
  foreign key (day_id, event_id) references public.event_days(id, event_id) on delete cascade
);

-- What each ticket actually bought.
create table public.event_ticket_days (
  ticket_id       uuid not null references public.event_tickets(id) on delete cascade,
  day_id          uuid not null references public.event_days(id) on delete cascade,
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  entries_allowed integer not null check (entries_allowed >= 1),
  entries_used    integer not null default 0 check (entries_used >= 0),
  last_scanned_at timestamptz,
  primary key (ticket_id, day_id),
  check (entries_used <= entries_allowed)
);
create index event_ticket_days_day_idx on public.event_ticket_days (day_id);

-- ---------------------------------------------------------------- access: read only; writes go through functions
alter table public.event_days enable row level security;
alter table public.event_ticket_type_days enable row level security;
alter table public.event_ticket_days enable row level security;
revoke all on public.event_days, public.event_ticket_type_days, public.event_ticket_days from anon, authenticated;
grant select on public.event_days, public.event_ticket_type_days to anon, authenticated;
grant select on public.event_ticket_days to authenticated;
grant all on public.event_days, public.event_ticket_type_days, public.event_ticket_days to service_role;

create policy event_days_public_read on public.event_days for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_days.event_id and e.status = 'active' and public.tenant_has_module(e.tenant_id, 'events')));
create policy event_days_staff_read on public.event_days for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'events.view') or public.user_has_permission(tenant_id, 'tickets.scan'));
create policy event_type_days_public_read on public.event_ticket_type_days for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_ticket_type_days.event_id and e.status = 'active' and public.tenant_has_module(e.tenant_id, 'events')));
create policy event_type_days_staff_read on public.event_ticket_type_days for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'events.view'));
create policy event_ticket_days_select on public.event_ticket_days for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'tickets.view')
    or exists (select 1 from public.event_tickets t join public.tenant_customers c on c.id = t.customer_id
               where t.id = event_ticket_days.ticket_id and c.profile_id = (select auth.uid())));

alter table public.event_scans drop constraint event_scans_result_check;
alter table public.event_scans add constraint event_scans_result_check
  check (result in ('valid','invalid','duplicate','wrong_event','wrong_day','cancelled','event_closed'));

-- ---------------------------------------------------------------- helpers
create function public._event_is_multi_day(p_event_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.event_days where event_id = p_event_id) $$;

create function public._event_type_days(p_type_id uuid) returns setof public.event_days
language sql stable security definer set search_path = public as $$
  select d.* from public.event_ticket_types t join public.event_days d on d.event_id = t.event_id
  where t.id = p_type_id
    and (t.all_days or exists (select 1 from public.event_ticket_type_days x where x.ticket_type_id = t.id and x.day_id = d.id))
  order by d.starts_at, d.id
$$;

-- Raises if this many of a tier can't be sold now. p_channel 'online' also applies the shop's cut-off:
-- a tier closes N minutes before its first day (full pass = day 1, day pass = its own day).
create function public._event_day_sale_check(p_type_id uuid, p_quantity integer, p_channel text, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.event_ticket_types; v_stop integer; v_first timestamptz; v_last timestamptz; v_full public.event_days;
begin
  select * into v_t from public.event_ticket_types where id = p_type_id;
  if not found or not public._event_is_multi_day(v_t.event_id) then return; end if;
  select min(starts_at), max(ends_at) into v_first, v_last from public._event_type_days(p_type_id);
  if v_last is null or v_last <= now() then
    raise exception 'Tickets are not on sale for this ticket type any more';
  end if;
  if p_channel = 'online' then
    select coalesce(max(stop_sales_minutes_before), 0) into v_stop from public.tenant_event_settings where tenant_id = v_t.tenant_id;
    if v_stop > 0 and p_at >= v_first - make_interval(mins => v_stop) then
      raise exception 'Tickets are not on sale for this ticket type any more (sales have closed)';
    end if;
  end if;
  -- Days that are already over don't count: a late full pass only takes places on the days still to come.
  select * into v_full from public._event_type_days(p_type_id) d
   where d.ends_at > now() and d.sold + p_quantity > d.capacity order by d.starts_at limit 1;
  if found then
    raise exception 'Only % left for %', greatest(v_full.capacity - v_full.sold, 0),
      coalesce(left(nullif(btrim(v_full.label), ''), 60), 'one of the days');
  end if;
end $$;

-- ---------------------------------------------------------------- selling (covers every sale path)
create function public.event_orders_day_capacity() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_at timestamptz := now();
begin
  if not public._event_is_multi_day(new.event_id) then return new; end if;
  -- Same order every time, so concurrent sales queue up here and the check below sees the latest counts.
  perform 1 from public.event_days where event_id = new.event_id order by starts_at, id for update;
  if new.channel = 'online' and new.payment_method = 'card' and new.idempotency_key like 'card-%' then
    select coalesce(min(created_at), v_at) into v_at from public.tenant_payments
     where tenant_id = new.tenant_id and id::text = substr(new.idempotency_key, 6);
  end if;
  perform public._event_day_sale_check(new.ticket_type_id, new.quantity, new.channel, v_at);
  return new;
end $$;
create trigger event_orders_day_capacity before insert on public.event_orders
  for each row execute function public.event_orders_day_capacity();

create function public.event_tickets_day_shape() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_n integer; v_admit boolean;
begin
  if not public._event_is_multi_day(new.event_id) then return new; end if;
  select count(*) into v_n from public._event_type_days(new.ticket_type_id) d where d.ends_at > now();
  v_admit := new.entries_used > 0;
  new.entries_allowed := new.entries_allowed * v_n;   -- total across the days; the limit per day is on event_ticket_days
  new.entries_used := case when v_admit then 1 else 0 end;
  new.status := case when new.entries_used >= new.entries_allowed then 'used' else 'issued' end;
  return new;
end $$;
-- Name sorts after event_tickets_guard, so the guard runs first.
create trigger event_tickets_shape before insert on public.event_tickets
  for each row execute function public.event_tickets_day_shape();

create function public.event_tickets_day_issue() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_per integer;
begin
  if not public._event_is_multi_day(new.event_id) then return null; end if;
  select entries_allowed into v_per from public.event_ticket_types where id = new.ticket_type_id;
  insert into public.event_ticket_days (ticket_id, day_id, tenant_id, entries_allowed, entries_used, last_scanned_at)
  select new.id, d.id, new.tenant_id, v_per,
         case when new.entries_used > 0 and d.id = public._event_current_day(new.event_id, now()) then 1 else 0 end,
         case when new.entries_used > 0 and d.id = public._event_current_day(new.event_id, now()) then now() end
    from public._event_type_days(new.ticket_type_id) d where d.ends_at > now();
  update public.event_days set sold = sold + 1
   where id in (select day_id from public.event_ticket_days where ticket_id = new.id);
  return null;
end $$;

create function public.event_tickets_day_release() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status in ('issued','used') and new.status in ('cancelled','refunded') then
    update public.event_days set sold = sold - 1
     where id in (select day_id from public.event_ticket_days where ticket_id = new.id);
  end if;
  return null;
end $$;

-- Which day a gate is working on: the running day, else the one whose gate has opened,
-- else one that ended under 2 hours ago, else (staff override) the day dated today.
create function public._event_current_day(p_event_id uuid, p_at timestamptz) returns uuid
language sql stable security definer set search_path = public as $$
  with e as (select tenant_id from public.events where id = p_event_id),
  g as (
    select coalesce((select s.gate_opens_minutes from public.tenant_event_scanner_settings s, e where s.tenant_id = e.tenant_id), 180) as mins,
           coalesce((select ts.timezone from public.tenant_settings ts, e where ts.tenant_id = e.tenant_id), 'Africa/Johannesburg') as tz
  )
  select d.id from public.event_days d, g
   where d.event_id = p_event_id
     and ((p_at >= d.starts_at - make_interval(mins => g.mins) and p_at < d.ends_at + interval '2 hours')
          or (d.starts_at at time zone g.tz)::date = (p_at at time zone g.tz)::date)
   order by case
       when p_at >= d.starts_at and p_at < d.ends_at then 0
       when p_at >= d.starts_at - make_interval(mins => g.mins) and p_at < d.starts_at then 1
       when p_at >= d.ends_at and p_at < d.ends_at + interval '2 hours' then 2
       else 3 end, d.starts_at desc
   limit 1
$$;

create trigger event_tickets_days_issue after insert on public.event_tickets
  for each row execute function public.event_tickets_day_issue();
create trigger event_tickets_days_release after update of status on public.event_tickets
  for each row execute function public.event_tickets_day_release();

-- "Admit at the door now" on a pass that isn't valid today sells it without admitting.
create function public.event_scans_day_admit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.result = 'valid' and new.ticket_id is not null and public._event_is_multi_day(new.event_id)
     and not exists (select 1 from public.event_ticket_days where ticket_id = new.ticket_id and entries_used > 0) then
    perform set_config('app.event_post', '1', true);
    update public.event_tickets set entries_used = 0, status = 'issued', first_scanned_at = null, last_scanned_at = null
     where id = new.ticket_id;
    return null;
  end if;
  return new;
end $$;
create trigger event_scans_day_admit before insert on public.event_scans
  for each row execute function public.event_scans_day_admit();

-- ---------------------------------------------------------------- guards against direct edits
create function public.events_day_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.start_time is distinct from old.start_time or new.end_time is distinct from old.end_time)
     and coalesce(current_setting('app.event_days', true), '') <> '1' and public._event_is_multi_day(old.id) then
    raise exception 'Change the days of this event, not its start or end time';
  end if;
  return new;
end $$;
create trigger events_day_guard before update on public.events for each row execute function public.events_day_guard();

create function public.event_types_all_days_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.all_days is distinct from old.all_days and coalesce(current_setting('app.event_days', true), '') <> '1' then
    raise exception 'Day coverage can only be changed with the event days';
  end if;
  return new;
end $$;
create trigger event_types_all_days_guard before update on public.event_ticket_types
  for each row execute function public.event_types_all_days_guard();

-- ---------------------------------------------------------------- saving days and coverage
-- p_days:  [{id?, starts_at, ends_at, label, capacity}]   ([] turns an unsold event back into single-day)
-- p_tiers: [{type_id, all_days, days:[positions in p_days, from 0]}]
-- p_extend_full: should full passes already sold get newly added days? null = not answered yet.
create function public.event_save_days(
  p_event_id uuid, p_days jsonb, p_tiers jsonb,
  p_confirm boolean default false, p_extend_full boolean default null, p_dry_run boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_e public.events; v_sold integer; v_was boolean; v_warn text[] := '{}'; v_ask_extend boolean := false;
  v_ids uuid[] := '{}'; v_new uuid[] := '{}'; v_id uuid; v_d jsonb; v_day public.event_days; v_t jsonb; v_type public.event_ticket_types;
  v_old uuid[]; v_next uuid[]; v_n integer;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_e from public.events where id = p_event_id for update;
  if not found or not (public.is_platform_admin() or public.user_has_permission(v_e.tenant_id, 'events.manage')) then
    raise exception 'Event not found';
  end if;
  if not public.tenant_has_module(v_e.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  perform 1 from public.event_days where event_id = p_event_id order by starts_at, id for update;
  v_was := public._event_is_multi_day(p_event_id);
  select count(*) into v_sold from public.event_tickets where event_id = p_event_id and status in ('issued','used');

  v_n := jsonb_array_length(p_days);
  if v_n = 1 or v_n > 31 then raise exception 'A multiple-day event needs between 2 and 31 days'; end if;
  if v_sold > 0 and v_was <> (v_n > 0) then
    raise exception 'This event has sold tickets, so it can''t switch between single and multiple days';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_days) with ordinality a(d, i)
    join jsonb_array_elements(p_days) with ordinality b(d, i) on a.i < b.i
    where (a.d->>'starts_at')::timestamptz < (b.d->>'ends_at')::timestamptz
      and (b.d->>'starts_at')::timestamptz < (a.d->>'ends_at')::timestamptz) then
    raise exception 'Two days overlap';
  end if;

  -- What would change for tickets already sold?
  for v_day in select * from public.event_days where event_id = p_event_id loop
    select d into v_d from jsonb_array_elements(p_days) d where d->>'id' = v_day.id::text;
    if v_d is null then
      if exists (select 1 from public.event_ticket_days where day_id = v_day.id and entries_used > 0) then
        raise exception 'A day that has had check-ins can''t be removed';
      end if;
      if exists (
        select 1 from public.event_ticket_days x join public.event_tickets t on t.id = x.ticket_id
         where x.day_id = v_day.id and t.status in ('issued','used')
           and not exists (select 1 from public.event_ticket_days y
                            where y.ticket_id = x.ticket_id and y.day_id::text in (select d->>'id' from jsonb_array_elements(p_days) d))) then
        raise exception 'Some tickets are only for a day you are removing. Refund them first.';
      end if;
      if v_day.sold > 0 then v_warn := v_warn || format('%s ticket(s) lose the removed day', v_day.sold); end if;
    else
      if (v_d->>'capacity')::integer < v_day.sold then raise exception 'A day''s capacity can''t go below the % already sold', v_day.sold; end if;
      if v_day.sold > 0 and ((v_d->>'starts_at')::timestamptz <> v_day.starts_at or (v_d->>'ends_at')::timestamptz <> v_day.ends_at) then
        v_warn := v_warn || format('%s ticket(s) are for a day whose date or time changes', v_day.sold);
      end if;
    end if;
  end loop;

  if v_was and exists (select 1 from jsonb_array_elements(p_days) d where d->>'id' is null)
     and exists (select 1 from public.event_tickets k join public.event_ticket_types t on t.id = k.ticket_type_id
                  where k.event_id = p_event_id and k.status in ('issued','used') and t.all_days) then
    v_ask_extend := p_extend_full is null;
    v_warn := v_warn || 'You are adding a day and full passes have already been sold'::text;
  end if;

  if v_was then
    for v_t in select * from jsonb_array_elements(p_tiers) loop
      select * into v_type from public.event_ticket_types where id = (v_t->>'type_id')::uuid and event_id = p_event_id;
      if not found or v_type.sold = 0 then continue; end if;
      select coalesce(array_agg(day_id::text order by day_id::text), '{}') into v_old
        from public.event_ticket_type_days where ticket_type_id = v_type.id;
      select coalesce(array_agg(p_days->(i::integer)->>'id' order by p_days->(i::integer)->>'id'), '{}') into v_next
        from jsonb_array_elements_text(coalesce(v_t->'days', '[]')) i;
      if v_type.all_days <> (v_t->>'all_days')::boolean or (not v_type.all_days and v_old::text[] is distinct from v_next::text[]) then
        v_warn := v_warn || format('%s has sold %s. Those tickets keep the days they bought; the change applies to new sales', v_type.name, v_type.sold);
      end if;
    end loop;
  end if;

  if p_dry_run or (cardinality(v_warn) > 0 and (not p_confirm or v_ask_extend)) then
    return jsonb_build_object('saved', false, 'needs_confirm', cardinality(v_warn) > 0, 'ask_extend', v_ask_extend, 'warnings', to_jsonb(v_warn));
  end if;

  -- Apply
  perform set_config('app.event_days', '1', true);
  perform set_config('app.event_post', '1', true);

  for v_day in select * from public.event_days where event_id = p_event_id
      and id::text not in (select coalesce(d->>'id', '') from jsonb_array_elements(p_days) d) loop
    update public.event_tickets t set entries_allowed = t.entries_allowed - x.entries_allowed,
           status = case when t.status = 'issued' and t.entries_used >= t.entries_allowed - x.entries_allowed then 'used' else t.status end
      from public.event_ticket_days x
     where x.ticket_id = t.id and x.day_id = v_day.id and t.entries_allowed > x.entries_allowed;
    delete from public.event_days where id = v_day.id;
  end loop;

  for v_d in select * from jsonb_array_elements(p_days) loop
    if v_d->>'id' is null then
      insert into public.event_days (tenant_id, event_id, starts_at, ends_at, label, capacity)
      values (v_e.tenant_id, p_event_id, (v_d->>'starts_at')::timestamptz, (v_d->>'ends_at')::timestamptz,
              nullif(left(btrim(coalesce(v_d->>'label','')), 80), ''), (v_d->>'capacity')::integer)
      returning id into v_id;
      v_new := v_new || v_id;
    else
      update public.event_days set starts_at = (v_d->>'starts_at')::timestamptz, ends_at = (v_d->>'ends_at')::timestamptz,
             label = nullif(left(btrim(coalesce(v_d->>'label','')), 80), ''), capacity = (v_d->>'capacity')::integer
       where id = (v_d->>'id')::uuid and event_id = p_event_id returning id into v_id;
      if v_id is null then raise exception 'One of the days wasn''t found. Reload and try again.'; end if;
    end if;
    v_ids := v_ids || v_id;
  end loop;

  for v_t in select * from jsonb_array_elements(p_tiers) loop
    v_id := (v_t->>'type_id')::uuid;
    if not exists (select 1 from public.event_ticket_types where id = v_id and event_id = p_event_id) then
      raise exception 'One of the tiers wasn''t found. Reload and try again.';
    end if;
    update public.event_ticket_types set all_days = (v_t->>'all_days')::boolean or v_n = 0 where id = v_id;
    delete from public.event_ticket_type_days where ticket_type_id = v_id;
    if v_n > 0 and not (v_t->>'all_days')::boolean then
      if jsonb_array_length(coalesce(v_t->'days','[]')) = 0 then raise exception 'Choose at least one day for each day pass'; end if;
      insert into public.event_ticket_type_days (ticket_type_id, day_id, event_id, tenant_id)
      select v_id, v_ids[i::integer + 1], p_event_id, v_e.tenant_id from jsonb_array_elements_text(v_t->'days') i;
    end if;
  end loop;

  if v_was and p_extend_full and cardinality(v_new) > 0 then
    if exists (select 1 from public.event_days d where d.id = any(v_new) and d.capacity <
        (select count(*) from public.event_tickets k join public.event_ticket_types t on t.id = k.ticket_type_id
          where k.event_id = p_event_id and k.status in ('issued','used') and t.all_days)) then
      raise exception 'The new day is too small for the full passes already sold';
    end if;
    with added as (
      insert into public.event_ticket_days (ticket_id, day_id, tenant_id, entries_allowed)
      select k.id, d, k.tenant_id, t.entries_allowed
        from public.event_tickets k join public.event_ticket_types t on t.id = k.ticket_type_id, unnest(v_new) d
       where k.event_id = p_event_id and k.status in ('issued','used') and t.all_days
      returning ticket_id, day_id, entries_allowed
    ), per_ticket as (
      select ticket_id, sum(entries_allowed)::integer as extra from added group by ticket_id
    )
    update public.event_tickets k set entries_allowed = k.entries_allowed + p.extra, status = 'issued'
      from per_ticket p where p.ticket_id = k.id;
    update public.event_days d set sold = (select count(*) from public.event_ticket_days x where x.day_id = d.id)
     where d.id = any(v_new);
  end if;

  if v_n > 0 then
    update public.events set (start_time, end_time) = (select min(starts_at), max(ends_at) from public.event_days where event_id = p_event_id)
     where id = p_event_id;
  end if;
  perform set_config('app.event_days', '', true);
  perform set_config('app.event_post', '', true);
  return jsonb_build_object('saved', true, 'day_ids', to_jsonb(v_ids));
end $$;

-- ---------------------------------------------------------------- check-in for multi-day events
create function public._event_check_in_day(p_event public.events, p_code text, p_gate text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_t public.event_tickets; v_x public.event_ticket_days; v_day public.event_days;
  v_code text := btrim(coalesce(p_code, '')); v_gate text := nullif(left(btrim(coalesce(p_gate, '')), 40), '');
  v_result text; v_msg text; v_type text; v_holder text; v_tz text;
begin
  perform set_config('app.event_post', '1', true);
  if p_event.status <> 'active' then
    v_result := 'event_closed'; v_msg := 'This event is not open for check-in';
  else
    select * into v_t from public.event_tickets
     where tenant_id = p_event.tenant_id and (qr_token = v_code or ticket_number = upper(v_code) or id::text = lower(v_code))
     limit 1 for update;
    if not found then v_result := 'invalid'; v_msg := 'Ticket not found';
    elsif v_t.event_id <> p_event.id then v_result := 'wrong_event'; v_msg := 'Ticket is for a different event';
    elsif v_t.status in ('cancelled','refunded') then v_result := 'cancelled'; v_msg := 'Ticket was ' || v_t.status;
    else
      select * into v_day from public.event_days where id = public._event_current_day(p_event.id, now());
      if not found then v_result := 'wrong_day'; v_msg := 'No day of this event is open right now';
      else
        select * into v_x from public.event_ticket_days where ticket_id = v_t.id and day_id = v_day.id for update;
        if not found then
          select coalesce((select timezone from public.tenant_settings where tenant_id = p_event.tenant_id), 'Africa/Johannesburg') into v_tz;
          select 'Not valid today. This ticket is for ' || string_agg(to_char(d.starts_at at time zone v_tz, 'Dy DD Mon'), ', ' order by d.starts_at)
            into v_msg from public.event_ticket_days x join public.event_days d on d.id = x.day_id where x.ticket_id = v_t.id;
          v_result := 'wrong_day'; v_msg := coalesce(v_msg, 'Not valid today');
        elsif v_x.entries_used >= v_x.entries_allowed then v_result := 'duplicate'; v_msg := 'Already checked in today';
        else
          update public.event_ticket_days set entries_used = entries_used + 1, last_scanned_at = now()
           where ticket_id = v_t.id and day_id = v_day.id returning * into v_x;
          update public.event_tickets set entries_used = entries_used + 1,
                 status = case when entries_used + 1 >= entries_allowed then 'used' else 'issued' end,
                 first_scanned_at = coalesce(first_scanned_at, now()), last_scanned_at = now()
           where id = v_t.id returning * into v_t;
          v_result := 'valid'; v_msg := 'Check-in successful';
        end if;
      end if;
    end if;
  end if;

  insert into public.event_scans (tenant_id, event_id, ticket_id, ticket_number, result, gate, scanned_by)
  values (p_event.tenant_id, p_event.id, v_t.id, coalesce(v_t.ticket_number, left(v_code, 64)), v_result, v_gate, p_actor);

  select name into v_type from public.event_ticket_types where id = v_t.ticket_type_id;
  select full_name into v_holder from public.tenant_customers where id = v_t.customer_id;
  return jsonb_strip_nulls(jsonb_build_object(
    'success', v_result = 'valid', 'result', v_result, 'message', v_msg,
    'ticket_number', v_t.ticket_number, 'ticket_type', v_type, 'holder', v_holder, 'day_label', v_day.label,
    'entries_used', v_x.entries_used, 'entries_allowed', v_x.entries_allowed, 'last_scanned_at', v_x.last_scanned_at));
end $$;

-- ---------------------------------------------------------------- wrap existing functions (single-day code is untouched)
alter function public.event_check_in_ticket(uuid,text,text) rename to _event_check_in_ticket_single;
alter function public.event_check_in_ticket_gate(uuid,uuid,text,text) rename to _event_check_in_ticket_gate_single;
alter function public.event_gate_check_in(uuid,uuid,text,text) rename to _event_gate_check_in_single;
alter function public.scanner_check_in_ticket(uuid,uuid,text,text) rename to _scanner_check_in_ticket_single;
alter function public.scanner_check_in_contact(uuid,uuid,text,text) rename to _scanner_check_in_contact_single;
alter function public.event_quote_whatsapp(uuid,uuid,uuid,integer) rename to _event_quote_whatsapp_single;
alter function public.event_purchase_ticket(uuid,integer,text) rename to _event_purchase_ticket_single;

create function public.event_check_in_ticket(p_event_id uuid, p_code text, p_gate text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.events;
begin
  if not public._event_is_multi_day(p_event_id) then return public._event_check_in_ticket_single(p_event_id, p_code, p_gate); end if;
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_e from public.events where id = p_event_id;
  if not public.tenant_has_module(v_e.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  if not public.user_has_permission(v_e.tenant_id, 'tickets.scan') then raise exception 'Not authorized'; end if;
  return public._event_check_in_day(v_e, p_code, p_gate, auth.uid());
end $$;

-- The three service-role gates share this shape.
create function public._event_gate_day(p_tenant_id uuid, p_event_id uuid, p_code text, p_gate text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_e public.events;
begin
  select * into v_e from public.events where id = p_event_id and tenant_id = p_tenant_id;
  if not found then raise exception 'Event not found'; end if;
  if not public.tenant_has_module(v_e.tenant_id, 'events') then raise exception 'Events are not enabled for this venue'; end if;
  return public._event_check_in_day(v_e, p_code, p_gate, null);
end $$;

create function public.event_check_in_ticket_gate(p_tenant_id uuid, p_event_id uuid, p_code text, p_gate text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._event_is_multi_day(p_event_id) then return public._event_check_in_ticket_gate_single(p_tenant_id, p_event_id, p_code, p_gate); end if;
  return public._event_gate_day(p_tenant_id, p_event_id, p_code, p_gate);
end $$;
create function public.event_gate_check_in(p_tenant_id uuid, p_event_id uuid, p_code text, p_gate text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._event_is_multi_day(p_event_id) then return public._event_gate_check_in_single(p_tenant_id, p_event_id, p_code, p_gate); end if;
  return public._event_gate_day(p_tenant_id, p_event_id, p_code, p_gate);
end $$;
create function public.scanner_check_in_ticket(p_tenant_id uuid, p_event_id uuid, p_code text, p_gate text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public._event_is_multi_day(p_event_id) then return public._scanner_check_in_ticket_single(p_tenant_id, p_event_id, p_code, p_gate); end if;
  if btrim(coalesce(p_code, '')) = '' then raise exception 'Scan or type a ticket first'; end if;
  return public._event_gate_day(p_tenant_id, p_event_id, p_code, p_gate);
end $$;

create function public.scanner_check_in_contact(p_tenant_id uuid, p_event_id uuid, p_contact text, p_gate text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_contact text := btrim(coalesce(p_contact, '')); v_email boolean := position('@' in coalesce(p_contact, '')) > 0;
  v_tail text := right(regexp_replace(coalesce(p_contact, ''), '\D', '', 'g'), 9);
  v_day uuid; v_num text; v_res jsonb; v_last jsonb; v_ok integer := 0; v_holder text;
begin
  if not public._event_is_multi_day(p_event_id) then return public._scanner_check_in_contact_single(p_tenant_id, p_event_id, p_contact, p_gate); end if;
  if v_contact = '' then raise exception 'Enter a phone number or email first'; end if;
  if not v_email and length(regexp_replace(v_contact, '\D', '', 'g')) < 9 then raise exception 'That does not look like a phone number'; end if;
  v_day := public._event_current_day(p_event_id, now());
  -- Tickets usable today first; if there are none, one other ticket so the gate can say why.
  for v_num in
    select t.ticket_number from public.event_tickets t
      left join public.tenant_customers c on c.id = t.customer_id and c.tenant_id = t.tenant_id
      left join public.event_ticket_days x on x.ticket_id = t.id and x.day_id = v_day
     where t.tenant_id = p_tenant_id and t.event_id = p_event_id and t.status in ('issued','used')
       and ((v_email and lower(c.email) = lower(v_contact))
         or (not v_email and (right(regexp_replace(coalesce(t.customer_phone,''), '\D', '', 'g'), 9) = v_tail
                           or right(regexp_replace(coalesce(c.phone,''), '\D', '', 'g'), 9) = v_tail)))
     order by (x.entries_used < x.entries_allowed) desc nulls last, t.ticket_number limit 100
  loop
    if v_ok > 0 and not exists (select 1 from public.event_ticket_days x join public.event_tickets t on t.id = x.ticket_id
         where t.tenant_id = p_tenant_id and t.ticket_number = v_num and x.day_id = v_day and x.entries_used < x.entries_allowed) then
      exit;
    end if;
    v_res := public._event_gate_day(p_tenant_id, p_event_id, v_num, p_gate);
    if (v_res->>'success')::boolean then v_ok := v_ok + 1; v_holder := v_res->>'holder';
    else v_last := v_res; exit; end if;
  end loop;
  if v_ok = 0 then
    return coalesce(v_last, jsonb_build_object('success', false, 'result', 'invalid', 'message', 'No valid tickets found for this contact'));
  end if;
  return jsonb_build_object('success', true, 'result', 'valid', 'ticket_count', v_ok, 'holder', v_holder,
    'message', format('Checked in %s ticket%s', v_ok, case when v_ok = 1 then '' else 's' end));
end $$;

create function public.event_quote_whatsapp(p_tenant_id uuid, p_customer_id uuid, p_ticket_type_id uuid, p_quantity integer)
returns table(event_id uuid, event_name text, event_start timestamptz, ticket_type_id uuid, ticket_type_name text,
              unit_price numeric, total numeric, available integer, quantity integer)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Not authorized'; end if;
  if exists (select 1 from public.event_ticket_types t where t.id = p_ticket_type_id and t.tenant_id = p_tenant_id) then
    perform public._event_day_sale_check(p_ticket_type_id, p_quantity, 'online', now());
  end if;
  return query
    select q.event_id, q.event_name, q.event_start, q.ticket_type_id, q.ticket_type_name, q.unit_price, q.total,
           least(q.available, coalesce((select min(greatest(d.capacity - d.sold, 0))::integer
                                          from public._event_type_days(p_ticket_type_id) d where d.ends_at > now()), q.available)),
           q.quantity
      from public._event_quote_whatsapp_single(p_tenant_id, p_customer_id, p_ticket_type_id, p_quantity) q;
end $$;

-- Cut-off fix: this logged-in purchase path skipped the shop's "stop selling" rule.
create function public.event_purchase_ticket(p_ticket_type_id uuid, p_quantity integer default 1, p_idempotency_key text default null)
returns public.event_orders language plpgsql security definer set search_path = public as $$
declare v_e public.events; v_stop integer;
begin
  select e.* into v_e from public.event_ticket_types t join public.events e on e.id = t.event_id where t.id = p_ticket_type_id;
  if found and not public._event_is_multi_day(v_e.id) then
    select coalesce(max(stop_sales_minutes_before), 0) into v_stop from public.tenant_event_settings where tenant_id = v_e.tenant_id;
    if v_stop > 0 and now() >= v_e.start_time - make_interval(mins => v_stop) then
      raise exception 'Ticket sales for this event have closed';
    end if;
  end if;
  return public._event_purchase_ticket_single(p_ticket_type_id, p_quantity, p_idempotency_key);
end $$;

-- Multi-day events apply the cut-off per tier (above), not against the event's first day.
create or replace function public._event_enforce_sales_rules(p_tenant_id uuid, p_event public.events, p_customer_id uuid, p_quantity integer)
returns void language plpgsql security definer set search_path = public as $$
declare s public.tenant_event_settings; v_have integer;
begin
  select * into s from public.tenant_event_settings where tenant_id = p_tenant_id;
  if not found then
    s.max_per_purchase := 10; s.max_per_customer := null; s.stop_sales_minutes_before := 0;
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > s.max_per_purchase then
    if s.max_per_purchase = 1 then raise exception 'You can buy 1 ticket at a time'; end if;
    raise exception 'You can buy between 1 and % tickets at a time', s.max_per_purchase;
  end if;
  if s.stop_sales_minutes_before > 0 and not public._event_is_multi_day(p_event.id)
     and now() >= p_event.start_time - make_interval(mins => s.stop_sales_minutes_before) then
    raise exception 'Ticket sales for this event have closed';
  end if;
  if s.max_per_customer is not null and p_customer_id is not null then
    select count(*) into v_have from public.event_tickets
     where tenant_id = p_tenant_id and event_id = p_event.id and customer_id = p_customer_id and status in ('issued','used');
    if v_have + p_quantity > s.max_per_customer then
      raise exception 'Limit of % tickets per person for this event (you have %)', s.max_per_customer, v_have;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- execute grants
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (
      p.proname like '\_event\_%single' or p.proname like '\_scanner\_%single'
      or p.proname in ('_event_is_multi_day','_event_type_days','_event_day_sale_check','_event_current_day','_event_check_in_day',
        '_event_gate_day','event_orders_day_capacity','event_tickets_day_shape','event_tickets_day_issue','event_tickets_day_release',
        'event_scans_day_admit','events_day_guard','event_types_all_days_guard','event_save_days','event_check_in_ticket',
        'event_check_in_ticket_gate','event_gate_check_in','scanner_check_in_ticket','scanner_check_in_contact',
        'event_quote_whatsapp','event_purchase_ticket'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.event_save_days(uuid,jsonb,jsonb,boolean,boolean,boolean),
  public.event_check_in_ticket(uuid,text,text), public.event_purchase_ticket(uuid,integer,text) to authenticated, service_role;
grant execute on function public.event_check_in_ticket_gate(uuid,uuid,text,text), public.event_gate_check_in(uuid,uuid,text,text),
  public.scanner_check_in_ticket(uuid,uuid,text,text), public.scanner_check_in_contact(uuid,uuid,text,text),
  public.event_quote_whatsapp(uuid,uuid,uuid,integer) to service_role;

commit;
