-- Removes personal details after a business closes its account. Money records (invoices, payments,
-- orders, payslips) are kept, with names and phone numbers stripped out.
-- Nothing is deleted unless (1) you closed the account with close_account(), (2) the waiting period has
-- passed and (3) you switched deletion on. Safe to run this file twice.

create table if not exists public.account_closures (
  tenant_id       uuid primary key references public.tenants(id),
  closed_at       timestamptz not null default now(),
  purge_after     timestamptz not null,
  data_purged_at  timestamptz,
  files_purged_at timestamptz,
  result          jsonb
);
create table if not exists public.account_purge_settings (
  only_row boolean primary key default true check (only_row),
  enabled  boolean not null default false
);
insert into public.account_purge_settings default values on conflict do nothing;

alter table public.account_closures enable row level security;
alter table public.account_purge_settings enable row level security;
revoke all on public.account_closures, public.account_purge_settings from anon, authenticated;

-- One list of what gets removed, used by both the preview and the real run.
create or replace function public.account_purge_rules()
returns table (tbl text, change text)   -- change null = delete the rows
language sql immutable set search_path = ''
as $$
  values
    ('messages', null), ('message_audio', null), ('conversation_states', null), ('conversations', null),
    ('event_messages', null), ('site_signups', null), ('whatsapp_optins', null), ('staff_notification_outbox', null),
    ('whatsapp_send_log', null), ('tenant_invites', null), ('kiosk_checkin_details', null),
    ('staff_bank_change_requests', null), ('lounge_guests', null),
    ('tenant_customers', $q$full_name = null, phone = 'deleted-' || id::text, email = null, whatsapp_opt_in = false$q$),
    ('staff', $q$name = 'Deleted staff', phone = null, email = null, whatsapp_verification_number = null, whatsapp_verified_number = null, whatsapp_opt_in = false$q$),
    ('staff_payroll_details', $q$id_number = null, bank_name = null, bank_account_number = null, bank_branch_code = null, bank_account_type = null$q$),
    ('orders', $q$customer_phone = 'deleted', customer_name = null, delivery_address = case when delivery_address is null then null else 'deleted' end$q$),
    ('order_drivers', $q$name = 'Deleted driver', phone = 'deleted-' || id::text$q$),
    ('event_orders', $q$customer_phone = null$q$),
    ('event_tickets', $q$customer_phone = null, holder_name = null, cancel_reason = null$q$),
    ('vvip_bookings', $q$notes = null, cancel_reason = null$q$),
    ('shisha_sessions', $q$customer_phone = null$q$),
    ('shisha_requests', $q$customer_phone = null, request_data = null, rejection_reason = null$q$),
    ('lounge_members', $q$ban_reason = null$q$),
    ('lounge_checkins', $q$refusal_reason = null, override_reason = null$q$),
    ('leave_requests', $q$reason = null, review_note = null$q$),
    ('tenant_payments', $q$metadata = '{}'::jsonb$q$),
    ('wallet_topups', $q$metadata = '{}'::jsonb$q$),
    ('tenant_settings', $q$contact_email = null, contact_phone = null, address = null$q$)
$$;

-- How many rows would be touched. Changes nothing.
create or replace function public.preview_account_purge(p_tenant uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare r record; n bigint; out jsonb := '{}';
begin
  for r in select * from public.account_purge_rules() loop
    execute format('select count(*) from public.%I where tenant_id = $1', r.tbl) into n using p_tenant;
    if n > 0 then out := out || jsonb_build_object(r.tbl, n); end if;
  end loop;
  return out;
end $$;

-- The real thing. All or nothing: if any step fails, nothing is changed.
create or replace function public.purge_account(p_tenant uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare r record; n bigint; out jsonb := '{}';
begin
  if not (select enabled from public.account_purge_settings) then
    raise exception 'Deletion is switched off';
  end if;
  perform 1 from public.account_closures c join public.tenants t on t.id = c.tenant_id
   where c.tenant_id = p_tenant and c.purge_after <= now() and c.data_purged_at is null and t.status <> 'active'
   for update;
  if not found then raise exception 'This account is not due for deletion'; end if;

  for r in select * from public.account_purge_rules() loop
    if r.change is null then
      execute format('delete from public.%I where tenant_id = $1', r.tbl) using p_tenant;
    else
      execute format('update public.%I set %s where tenant_id = $1', r.tbl, r.change) using p_tenant;
    end if;
    get diagnostics n = row_count;
    if n > 0 then out := out || jsonb_build_object(r.tbl, n); end if;
  end loop;

  update public.account_closures set data_purged_at = now(), result = out where tenant_id = p_tenant;
  return out;
end $$;

-- Close an account: modules stop now, deletion is due after 85 days (inside the 90 promised).
create or replace function public.close_account(p_slug text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  update public.tenants set status = 'inactive' where slug = p_slug returning id into v_id;
  if v_id is null then raise exception 'No business with the address "%"', p_slug; end if;
  insert into public.account_closures (tenant_id, purge_after) values (v_id, now() + interval '85 days')
  on conflict (tenant_id) do nothing;
  return 'Closed. Personal details are due for deletion on ' ||
    (select purge_after::date::text from public.account_closures where tenant_id = v_id);
end $$;

-- Changed their mind (only works before anything was deleted).
create or replace function public.reopen_account(p_slug text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  delete from public.account_closures c using public.tenants t
   where t.id = c.tenant_id and t.slug = p_slug and c.data_purged_at is null returning t.id into v_id;
  if v_id is null then raise exception 'Nothing to reopen for "%"', p_slug; end if;
  update public.tenants set status = 'active' where id = v_id;
  return 'Reopened';
end $$;

revoke all on function public.account_purge_rules(), public.preview_account_purge(uuid), public.purge_account(uuid),
  public.close_account(text), public.reopen_account(text) from public, anon, authenticated;
grant execute on function public.account_purge_rules(), public.preview_account_purge(uuid), public.purge_account(uuid) to service_role;
