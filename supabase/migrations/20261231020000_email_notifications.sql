-- Email step 1: each business chooses which messages go by email. The platform's one Resend account sends them.
-- Safe to run twice. Only adds new things; no existing table is changed.

create table if not exists public.tenant_email_settings (
  tenant_id  uuid primary key references public.tenants(id) on delete cascade,
  enabled    boolean not null default false,
  rules      jsonb not null default '{}'::jsonb,   -- {"booking_confirmation": true, ...}
  updated_at timestamptz not null default now()
);

create table if not exists public.email_send_log (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id) on delete cascade,
  event               text not null,
  recipient_hint      text,              -- masked, e.g. jo***@gmail.com
  status              text not null check (status in ('sending','sent','failed','skipped')),
  detail              text,
  provider_message_id text,
  booking_id          uuid,
  queue_entry_id      uuid,
  dedupe_key          text,
  created_at          timestamptz not null default now()
);
create index if not exists email_send_log_tenant_idx on public.email_send_log (tenant_id, created_at desc);
-- The same message isn't sent twice.
create unique index if not exists email_send_log_dedupe_idx on public.email_send_log (tenant_id, dedupe_key)
  where dedupe_key is not null and status in ('sending','sent');

alter table public.tenant_email_settings enable row level security;
alter table public.email_send_log        enable row level security;

-- Owners may read their own rows. Only the server (service role) may write.
revoke all on public.tenant_email_settings, public.email_send_log from anon, authenticated;
grant select on public.tenant_email_settings, public.email_send_log to authenticated;
grant all on public.tenant_email_settings, public.email_send_log to service_role;

drop policy if exists tenant_email_settings_select on public.tenant_email_settings;
create policy tenant_email_settings_select on public.tenant_email_settings for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'settings.manage'));
drop policy if exists email_send_log_select on public.email_send_log;
create policy email_send_log_select on public.email_send_log for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'settings.manage'));

-- When a closed account's personal details are deleted, remove its email log too.
create or replace function public.trg_purge_email_data()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.email_send_log where tenant_id = new.tenant_id;
  delete from public.tenant_email_settings where tenant_id = new.tenant_id;
  return new;
end $$;
revoke all on function public.trg_purge_email_data() from public, anon, authenticated;

do $$
begin
  if to_regclass('public.account_closures') is not null then
    drop trigger if exists account_closures_purge_email on public.account_closures;
    create trigger account_closures_purge_email after update of data_purged_at on public.account_closures
      for each row when (old.data_purged_at is null and new.data_purged_at is not null)
      execute function public.trg_purge_email_data();
  end if;
end $$;
