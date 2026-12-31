-- Yearly software licences for Event Management. Replaces per-ticket / per-table billing for any shop that holds one.
-- Shops without a licence keep being billed as before. Safe to run twice.
-- RLS on with no policies: server (service role) only.

create extension if not exists btree_gist;

create table if not exists public.event_licence_editions (
  key                text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name               text not null,
  annual_price_cents integer not null check (annual_price_cents >= 0),
  currency           text not null default 'ZAR',
  max_gate_devices   integer not null check (max_gate_devices between 1 and 20),
  max_staff          integer not null check (max_staff >= 1),
  features           text[] not null default '{}',
  sort_order         integer not null default 0,
  is_active          boolean not null default true
);

-- Starting prices: edit them at Platform > Licences.
insert into public.event_licence_editions (key, name, annual_price_cents, max_gate_devices, max_staff, features, sort_order) values
  ('essentials',   'Essentials',   590000,  2,  5,   '{}', 1),
  ('professional', 'Professional', 1190000, 6,  15,  '{box_office,vvip,reserved_seating,multi_day}', 2),
  ('enterprise',   'Enterprise',   2400000, 20, 100, '{box_office,vvip,reserved_seating,multi_day}', 3)
on conflict (key) do nothing;

create sequence if not exists public.event_licence_no_seq start 1001;

create table if not exists public.event_licences (
  id               uuid primary key default gen_random_uuid(),
  licence_no       text not null unique default ('ZE-' || nextval('public.event_licence_no_seq')::text),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  edition_key      text not null references public.event_licence_editions(key) on update cascade,
  -- Terms are copied from the edition when issued, so later price changes never touch a signed licence.
  edition_name     text not null,
  price_cents      integer not null check (price_cents >= 0),
  currency         text not null default 'ZAR',
  max_gate_devices integer not null check (max_gate_devices >= 1),
  max_staff        integer not null check (max_staff >= 1),
  features         text[] not null default '{}',
  starts_on        date not null check (extract(day from starts_on) = 1),
  ends_on          date not null,
  -- pending = a renewal that has been invoiced but not paid yet.
  status           text not null default 'active' check (status in ('active', 'pending', 'cancelled')),
  auto_renew       boolean not null default true,
  -- Cancelled licences that ran: the first month no longer covered. null = it never counts.
  cancelled_from   date,
  invoice_id       uuid references public.tenant_invoices(id) on delete set null,
  -- When the edition's add-ons were switched on for the shop (done once, on or after starts_on).
  modules_applied_at timestamptz,
  created_at       timestamptz not null default now(),
  check (ends_on = (starts_on + interval '1 year' - interval '1 day')::date),
  constraint event_licences_no_overlap exclude using gist
    (tenant_id with =, daterange(starts_on, ends_on, '[]') with &&) where (status <> 'cancelled')
);
create index if not exists event_licences_tenant_idx on public.event_licences (tenant_id, starts_on desc);

alter table public.event_licence_editions enable row level security;
alter table public.event_licences         enable row level security;
revoke all on sequence public.event_licence_no_seq from anon, authenticated;
