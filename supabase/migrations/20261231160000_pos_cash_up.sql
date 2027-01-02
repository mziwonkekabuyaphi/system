-- Daily cash-up and till figures for Analytics.
-- Needs 20261231150000_pos_take_payment.sql first. Safe to run twice.

create table if not exists public.pos_cash_ups (
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  day           date not null,
  opening_float numeric(12,2) not null check (opening_float >= 0),
  counted_cash  numeric(12,2) not null check (counted_cash >= 0),
  expected_cash numeric(12,2) not null,
  note          text check (char_length(note) <= 300),
  closed_by     uuid,
  closed_at     timestamptz not null default now(),
  primary key (tenant_id, day)
);
alter table public.pos_cash_ups enable row level security;
revoke all on public.pos_cash_ups from anon, authenticated;
create index if not exists pos_sales_tenant_voided on public.pos_sales (tenant_id, voided_at) where voided_at is not null;

-- Till figures for the shop's own calendar days, p_start inclusive to p_end exclusive.
-- Sales figures leave voided sales out. The cash drawer figures follow the money: cash taken on the day of
-- the sale, cash handed back on the day of the void (which may be a later day).
create or replace function public.pos_report(p_tenant uuid, p_start date, p_end date, p_tz text)
returns jsonb
language sql stable security definer set search_path to 'public'
as $function$
  with w as (select (p_start::timestamp at time zone p_tz) as f, (p_end::timestamp at time zone p_tz) as t),
  made as (
    select s.*, (s.created_at at time zone p_tz)::date as day from pos_sales s, w
     where s.tenant_id = p_tenant and s.created_at >= w.f and s.created_at < w.t
  ),
  live as (select * from made where voided_at is null),
  voided as (
    select s.* from pos_sales s, w
     where s.tenant_id = p_tenant and s.voided_at >= w.f and s.voided_at < w.t
  ),
  lines as (select l.* from pos_sale_lines l join live s on s.id = l.sale_id),
  pays as (select p.method, p.amount from pos_sale_payments p join live s on s.id = p.sale_id)
  select jsonb_build_object(
    'sales', (select count(*) from live),
    'total', (select coalesce(sum(total), 0) from live),
    'paid_online', (select coalesce(sum(paid_online), 0) from live),
    'cash', (select coalesce(sum(amount), 0) from pays where method = 'cash'),
    'card', (select coalesce(sum(amount), 0) from pays where method = 'card'),
    'eft', (select coalesce(sum(amount), 0) from pays where method = 'eft'),
    'services', (select coalesce(sum(line_total), 0) from lines where kind = 'service'),
    'products', (select coalesce(sum(line_total), 0) from lines where kind = 'product'),
    'voided_count', (select count(*) from voided),
    'voided_total', (select coalesce(sum(total), 0) from voided),
    'cash_in', (select coalesce(sum(p.amount), 0) from pos_sale_payments p join made s on s.id = p.sale_id where p.method = 'cash'),
    'cash_back', (select coalesce(sum(p.amount), 0) from pos_sale_payments p join voided s on s.id = p.sale_id where p.method = 'cash'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'total', coalesce(x.total, 0)) order by d.day), '[]'::jsonb)
                from (select g::date as day from generate_series(p_start, p_end - 1, interval '1 day') g) d
                left join (select day, sum(total) as total from live group by day) x using (day)),
    'top_items', (select coalesce(jsonb_agg(to_jsonb(i) order by i.total desc, i.name), '[]'::jsonb)
                    from (select name, kind, sum(quantity) as quantity, sum(line_total) as total
                            from lines group by name, kind order by sum(line_total) desc, name limit 10) i)
  )
$function$;

-- Records the count for one day. The expected cash is worked out here, never sent by the browser.
create or replace function public.pos_close_day(
  p_tenant uuid, p_user uuid, p_day date, p_tz text, p_float numeric, p_counted numeric, p_note text, p_redo boolean
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_report jsonb;
  v_expected numeric(12,2);
begin
  if not module_effective(p_tenant, 'pos') then return jsonb_build_object('outcome', 'not_enabled'); end if;
  if p_day is null or p_day > (now() at time zone p_tz)::date then return jsonb_build_object('outcome', 'invalid_day'); end if;
  if p_float is null or p_counted is null or p_float < 0 or p_counted < 0 or p_float > 10000000 or p_counted > 10000000 then
    return jsonb_build_object('outcome', 'invalid_amount');
  end if;

  -- Same lock as a sale, so no sale lands between adding up and saving.
  perform pg_advisory_xact_lock(hashtextextended('pos:' || p_tenant::text, 0));

  if not coalesce(p_redo, false) and exists (select 1 from pos_cash_ups where tenant_id = p_tenant and day = p_day) then
    return jsonb_build_object('outcome', 'already_closed');
  end if;

  v_report := pos_report(p_tenant, p_day, p_day + 1, p_tz);
  v_expected := p_float + (v_report->>'cash_in')::numeric - (v_report->>'cash_back')::numeric;

  insert into pos_cash_ups (tenant_id, day, opening_float, counted_cash, expected_cash, note, closed_by)
  values (p_tenant, p_day, p_float, p_counted, v_expected, nullif(left(btrim(coalesce(p_note, '')), 300), ''), p_user)
  on conflict (tenant_id, day) do update
    set opening_float = excluded.opening_float, counted_cash = excluded.counted_cash,
        expected_cash = excluded.expected_cash, note = excluded.note, closed_by = excluded.closed_by, closed_at = now();

  return jsonb_build_object('outcome', 'ok', 'expected', v_expected);
end
$function$;

revoke all on function public.pos_report(uuid, date, date, text) from public, anon, authenticated;
revoke all on function public.pos_close_day(uuid, uuid, date, text, numeric, numeric, text, boolean) from public, anon, authenticated;
grant execute on function public.pos_report(uuid, date, date, text) to service_role;
grant execute on function public.pos_close_day(uuid, uuid, date, text, numeric, numeric, text, boolean) to service_role;
