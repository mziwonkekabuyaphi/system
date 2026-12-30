-- SMS step 1: each business connects its own SMSPortal account and chooses which messages go by SMS.
-- Safe to run twice. Only adds new things; no existing table is changed.

create table if not exists public.tenant_sms_integrations (
  tenant_id     uuid primary key references public.tenants(id) on delete cascade,
  provider      text not null default 'smsportal' check (provider in ('smsportal')),
  client_id     text not null,
  api_secret_id uuid not null,          -- the secret itself is in Vault, never in this table
  key_hint      text,
  last_error    text,
  last_error_at timestamptz,
  connected_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.tenant_sms_settings (
  tenant_id  uuid primary key references public.tenants(id) on delete cascade,
  enabled    boolean not null default false,
  rules      jsonb not null default '{}'::jsonb,   -- {"booking_reminder": "fallback", ...}
  updated_at timestamptz not null default now()
);

create table if not exists public.sms_send_log (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id) on delete cascade,
  event               text not null,
  recipient_hint      text,              -- last 4 digits only
  status              text not null check (status in ('sending','sent','failed','skipped')),
  detail              text,
  segments            int,
  provider_message_id text,
  booking_id          uuid,
  queue_entry_id      uuid,
  dedupe_key          text,
  created_at          timestamptz not null default now()
);
create index if not exists sms_send_log_tenant_idx on public.sms_send_log (tenant_id, created_at desc);
-- The same message can't be paid for twice.
create unique index if not exists sms_send_log_dedupe_idx on public.sms_send_log (tenant_id, dedupe_key)
  where dedupe_key is not null and status in ('sending','sent');

alter table public.tenant_sms_integrations enable row level security;
alter table public.tenant_sms_settings     enable row level security;
alter table public.sms_send_log            enable row level security;

-- Owners may read their own rows. Only the server (service role) may write.
revoke all on public.tenant_sms_integrations, public.tenant_sms_settings, public.sms_send_log from anon, authenticated;
grant select on public.tenant_sms_integrations, public.tenant_sms_settings, public.sms_send_log to authenticated;
grant all on public.tenant_sms_integrations, public.tenant_sms_settings, public.sms_send_log to service_role;

drop policy if exists tenant_sms_integrations_select on public.tenant_sms_integrations;
create policy tenant_sms_integrations_select on public.tenant_sms_integrations for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'settings.manage'));
drop policy if exists tenant_sms_settings_select on public.tenant_sms_settings;
create policy tenant_sms_settings_select on public.tenant_sms_settings for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'settings.manage'));
drop policy if exists sms_send_log_select on public.sms_send_log;
create policy sms_send_log_select on public.sms_send_log for select to authenticated
  using (public.is_platform_admin() or public.user_has_permission(tenant_id, 'settings.manage'));

create or replace function public.sms_connect(p_tenant_id uuid, p_client_id text, p_secret text, p_key_hint text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_name text := 'sms_smsportal_secret_' || p_tenant_id::text; v_id uuid;
begin
  if coalesce(p_client_id, '') = '' or coalesce(p_secret, '') = '' then
    raise exception 'missing_credentials' using errcode = '22023';
  end if;
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'SMSPortal API secret');
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'SMSPortal API secret');
  end if;
  insert into public.tenant_sms_integrations (tenant_id, client_id, api_secret_id, key_hint)
  values (p_tenant_id, p_client_id, v_id, p_key_hint)
  on conflict (tenant_id) do update
    set client_id = excluded.client_id, api_secret_id = excluded.api_secret_id, key_hint = excluded.key_hint,
        last_error = null, last_error_at = null, updated_at = now();
end $$;

create or replace function public.get_tenant_sms_credentials(p_tenant_id uuid)
returns table (client_id text, api_secret text)
language sql security definer set search_path = ''
as $$
  select i.client_id, s.decrypted_secret
  from public.tenant_sms_integrations i
  join vault.decrypted_secrets s on s.id = i.api_secret_id
  where i.tenant_id = p_tenant_id;
$$;

create or replace function public.sms_disconnect(p_tenant_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tenant_sms_integrations where tenant_id = p_tenant_id;
  delete from vault.secrets where name = 'sms_smsportal_secret_' || p_tenant_id::text;
end $$;

revoke all on function public.sms_connect(uuid, text, text, text), public.get_tenant_sms_credentials(uuid),
  public.sms_disconnect(uuid) from public, anon, authenticated;
grant execute on function public.sms_connect(uuid, text, text, text), public.get_tenant_sms_credentials(uuid),
  public.sms_disconnect(uuid) to service_role;

-- When a closed account's personal details are deleted, remove its SMS key and log too.
create or replace function public.trg_purge_sms_data()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.sms_disconnect(new.tenant_id);
  delete from public.sms_send_log where tenant_id = new.tenant_id;
  return new;
end $$;
revoke all on function public.trg_purge_sms_data() from public, anon, authenticated;

do $$
begin
  if to_regclass('public.account_closures') is not null then
    drop trigger if exists account_closures_purge_sms on public.account_closures;
    create trigger account_closures_purge_sms after update of data_purged_at on public.account_closures
      for each row when (old.data_purged_at is null and new.data_purged_at is not null)
      execute function public.trg_purge_sms_data();
  end if;
end $$;
