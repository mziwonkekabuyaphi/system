-- Booking widget: which shops have it on, and which websites may show it.
create table if not exists public.tenant_widget_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  enabled boolean not null default false,
  allowed_origins text[] not null default '{}',
  updated_at timestamptz not null default now()
);
-- Only the server (service role) reads or writes this table.
alter table public.tenant_widget_settings enable row level security;
