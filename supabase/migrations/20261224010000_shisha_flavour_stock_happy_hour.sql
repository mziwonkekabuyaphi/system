-- Shisha upgrades: flavour stock in grams (cost per tin, auto Sold out at zero, profit per flavour)
-- and happy hour pricing (% off by day and time).
--
-- Safe to run more than once. Run it BEFORE deploying the new code.
--
-- How stock works:
--   * A flavour can opt in with track_stock. Every new session of that flavour uses grams_per_session grams.
--   * A database trigger does the deduction, so it can't be skipped by any code path, and it flips the flavour
--     to "Sold out" (is_available = false) when stock reaches zero.
--   * Every movement (session use, restock, count correction) is a row in shisha_flavour_stock_ledger, which
--     is also what the profit report reads. Each session row remembers the cost per gram at that moment, so
--     changing a tin price later does not rewrite old profit.

-- ---------------------------------------------------------------------------
-- 1. Flavours: stock settings
-- ---------------------------------------------------------------------------
alter table public.shisha_products
  add column if not exists track_stock        boolean       not null default false,
  add column if not exists stock_grams        numeric(10,1) not null default 0,
  add column if not exists grams_per_session  numeric(8,1)  not null default 20 check (grams_per_session >= 0),
  add column if not exists tin_grams          numeric(8,1)  check (tin_grams > 0),
  add column if not exists cost_per_tin       numeric(10,2) check (cost_per_tin >= 0),
  add column if not exists low_stock_grams    numeric(10,1) not null default 200 check (low_stock_grams >= 0);

create table if not exists public.shisha_flavour_stock_ledger (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  product_id    uuid not null references public.shisha_products(id) on delete cascade,
  session_id    uuid,
  kind          text not null check (kind in ('session', 'restock', 'adjustment')),
  -- Signed: negative = used, positive = added.
  grams         numeric(10,1) not null,
  -- Cost per gram at the time (from the tin price / tin size). null = no cost set.
  cost_per_gram numeric(12,6),
  note          text check (char_length(note) <= 200),
  created_by    uuid,
  occurred_at   timestamptz not null default now()
);

create index if not exists shisha_flavour_stock_ledger_tenant_time_idx
  on public.shisha_flavour_stock_ledger (tenant_id, occurred_at desc);
create index if not exists shisha_flavour_stock_ledger_product_idx
  on public.shisha_flavour_stock_ledger (product_id, occurred_at desc);

alter table public.shisha_flavour_stock_ledger enable row level security;

-- Deduct tobacco whenever a session is created.
create or replace function public.shisha_record_flavour_usage()
returns trigger
language plpgsql
as $$
declare
  p record;
  cpg numeric;
begin
  if new.product_id is null then
    return new;
  end if;

  select track_stock, grams_per_session, tin_grams, cost_per_tin
    into p
    from public.shisha_products
   where id = new.product_id and tenant_id = new.tenant_id
   for update;

  if not found or not p.track_stock or coalesce(p.grams_per_session, 0) <= 0 then
    return new;
  end if;

  cpg := case when p.tin_grams is not null and p.tin_grams > 0 and p.cost_per_tin is not null
              then p.cost_per_tin / p.tin_grams end;

  insert into public.shisha_flavour_stock_ledger (tenant_id, product_id, session_id, kind, grams, cost_per_gram)
  values (new.tenant_id, new.product_id, new.id, 'session', -p.grams_per_session, cpg);

  update public.shisha_products
     set stock_grams  = stock_grams - p.grams_per_session,
         is_available = case when stock_grams - p.grams_per_session <= 0 then false else is_available end
   where id = new.product_id and tenant_id = new.tenant_id;

  return new;
end;
$$;

drop trigger if exists shisha_sessions_flavour_usage on public.shisha_sessions;
create trigger shisha_sessions_flavour_usage
  after insert on public.shisha_sessions
  for each row execute function public.shisha_record_flavour_usage();

-- Restock / correct the count. One function so the ledger row and the running total always move together.
--   p_mode = 'restock'    : p_grams is ADDED
--   p_mode = 'adjustment' : p_grams is the NEW total (the function records the difference)
-- A restock that brings a sold-out flavour back above zero makes it available again.
-- Returns the new stock.
create or replace function public.shisha_adjust_flavour_stock(
  p_tenant     uuid,
  p_product    uuid,
  p_mode       text,
  p_grams      numeric,
  p_cost_per_tin numeric,
  p_note       text,
  p_by         uuid
) returns numeric
language plpgsql
as $$
declare
  p record;
  delta numeric;
  cpg numeric;
  v_cost numeric;
  new_stock numeric;
begin
  if p_mode not in ('restock', 'adjustment') then
    raise exception 'bad mode';
  end if;

  select stock_grams, tin_grams, cost_per_tin, is_available
    into p
    from public.shisha_products
   where id = p_product and tenant_id = p_tenant and archived_at is null
   for update;
  if not found then
    raise exception 'flavour not found';
  end if;

  v_cost := p.cost_per_tin;
  -- A new tin price on a restock becomes the flavour's price from now on.
  if p_mode = 'restock' and p_cost_per_tin is not null then
    update public.shisha_products set cost_per_tin = p_cost_per_tin where id = p_product and tenant_id = p_tenant;
    v_cost := p_cost_per_tin;
  end if;

  delta := case when p_mode = 'restock' then p_grams else p_grams - p.stock_grams end;
  if delta = 0 then
    return p.stock_grams;
  end if;

  cpg := case when p.tin_grams is not null and p.tin_grams > 0 and v_cost is not null
              then v_cost / p.tin_grams end;

  insert into public.shisha_flavour_stock_ledger (tenant_id, product_id, kind, grams, cost_per_gram, note, created_by)
  values (p_tenant, p_product, p_mode, delta, cpg, nullif(left(coalesce(p_note, ''), 200), ''), p_by);

  new_stock := p.stock_grams + delta;
  update public.shisha_products
     set stock_grams  = new_stock,
         is_available = case when p.stock_grams <= 0 and new_stock > 0 then true else is_available end
   where id = p_product and tenant_id = p_tenant;

  return new_stock;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Happy hour: price rules (percent off on chosen days and times)
-- ---------------------------------------------------------------------------
create table if not exists public.shisha_price_rules (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  is_active    boolean not null default true,
  -- Days the window STARTS on: 0 = Sunday ... 6 = Saturday. A 22:00-02:00 rule ticked for Friday runs until 02:00 Saturday.
  days         smallint[] not null check (cardinality(days) between 1 and 7),
  -- Minutes since midnight, shop time. end_minute <= start_minute means the window runs past midnight.
  start_minute smallint not null check (start_minute between 0 and 1439),
  end_minute   smallint not null check (end_minute between 1 and 1440 and end_minute <> start_minute),
  percent_off  numeric(5,2) not null check (percent_off > 0 and percent_off <= 100),
  -- null = every flavour
  product_ids  uuid[],
  created_at   timestamptz not null default now(),
  archived_at  timestamptz
);

create index if not exists shisha_price_rules_tenant_idx
  on public.shisha_price_rules (tenant_id) where archived_at is null;

alter table public.shisha_price_rules enable row level security;

-- What was actually charged: the discount given and the rule that gave it (kept even if the rule is deleted later).
alter table public.shisha_sessions
  add column if not exists discount_amount numeric(10,2) not null default 0 check (discount_amount >= 0),
  add column if not exists price_rule_name text;
