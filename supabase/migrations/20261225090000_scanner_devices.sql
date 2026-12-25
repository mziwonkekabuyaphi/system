-- Paired gate-scanner devices (/scan/<slug>). Same idea as the clock-in tablets, kept in separate tables
-- so a paired staff tablet can never admit tickets. Off by default: nothing changes until a shop switches it on.
-- Only hashes of codes and device tokens are stored. RLS on with no policies: server (service role) only.

alter table public.tenant_event_scanner_settings
  add column if not exists require_paired_device boolean not null default false;

create table if not exists public.scanner_devices (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  token_hash   text not null unique,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at   timestamptz
);
create index if not exists scanner_devices_tenant_idx on public.scanner_devices (tenant_id) where revoked_at is null;

create table if not exists public.scanner_pairing_codes (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  code_hash   text not null,
  device_name text not null,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists scanner_pairing_codes_lookup_idx on public.scanner_pairing_codes (tenant_id, code_hash);

alter table public.scanner_devices       enable row level security;
alter table public.scanner_pairing_codes enable row level security;
