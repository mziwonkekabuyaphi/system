-- SMS: BulkSMS as a second provider next to SMSPortal. One provider per business.
-- Run AFTER 20261231000000_sms_integration.sql. Safe to run twice.

alter table public.tenant_sms_integrations drop constraint if exists tenant_sms_integrations_provider_check;
alter table public.tenant_sms_integrations
  add constraint tenant_sms_integrations_provider_check check (provider in ('smsportal', 'bulksms'));

-- Connect either provider. client_id is the SMSPortal Client ID or the BulkSMS Token ID.
create or replace function public.sms_connect_account(
  p_tenant_id uuid, p_provider text, p_client_id text, p_secret text, p_key_hint text
)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_name text; v_id uuid;
begin
  if p_provider is null or p_provider not in ('smsportal', 'bulksms') then
    raise exception 'unknown_provider' using errcode = '22023';
  end if;
  if coalesce(p_client_id, '') = '' or coalesce(p_secret, '') = '' then
    raise exception 'missing_credentials' using errcode = '22023';
  end if;
  v_name := 'sms_' || p_provider || '_secret_' || p_tenant_id::text;
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'SMS API secret');
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'SMS API secret');
  end if;
  insert into public.tenant_sms_integrations (tenant_id, provider, client_id, api_secret_id, key_hint)
  values (p_tenant_id, p_provider, p_client_id, v_id, p_key_hint)
  on conflict (tenant_id) do update
    set provider = excluded.provider, client_id = excluded.client_id, api_secret_id = excluded.api_secret_id,
        key_hint = excluded.key_hint, last_error = null, last_error_at = null, updated_at = now();
  -- Switching provider: don't keep the old provider's secret.
  delete from vault.secrets
  where name in ('sms_smsportal_secret_' || p_tenant_id::text, 'sms_bulksms_secret_' || p_tenant_id::text)
    and name <> v_name;
end $$;

create or replace function public.get_tenant_sms_account(p_tenant_id uuid)
returns table (provider text, client_id text, api_secret text)
language sql security definer set search_path = ''
as $$
  select i.provider, i.client_id, s.decrypted_secret
  from public.tenant_sms_integrations i
  join vault.decrypted_secrets s on s.id = i.api_secret_id
  where i.tenant_id = p_tenant_id;
$$;

-- The two older functions stay, for code that is still live while you upload.
-- They are SMSPortal only, so a BulkSMS key can never be sent to SMSPortal.
create or replace function public.get_tenant_sms_credentials(p_tenant_id uuid)
returns table (client_id text, api_secret text)
language sql security definer set search_path = ''
as $$
  select i.client_id, s.decrypted_secret
  from public.tenant_sms_integrations i
  join vault.decrypted_secrets s on s.id = i.api_secret_id
  where i.tenant_id = p_tenant_id and i.provider = 'smsportal';
$$;

create or replace function public.sms_connect(p_tenant_id uuid, p_client_id text, p_secret text, p_key_hint text)
returns void language sql security definer set search_path = ''
as $$
  select public.sms_connect_account(p_tenant_id, 'smsportal', p_client_id, p_secret, p_key_hint);
$$;

create or replace function public.sms_disconnect(p_tenant_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.tenant_sms_integrations where tenant_id = p_tenant_id;
  delete from vault.secrets
  where name in ('sms_smsportal_secret_' || p_tenant_id::text, 'sms_bulksms_secret_' || p_tenant_id::text);
end $$;

revoke all on function public.sms_connect_account(uuid, text, text, text, text), public.get_tenant_sms_account(uuid),
  public.get_tenant_sms_credentials(uuid), public.sms_connect(uuid, text, text, text), public.sms_disconnect(uuid)
  from public, anon, authenticated;
grant execute on function public.sms_connect_account(uuid, text, text, text, text), public.get_tenant_sms_account(uuid),
  public.get_tenant_sms_credentials(uuid), public.sms_connect(uuid, text, text, text), public.sms_disconnect(uuid)
  to service_role;
