-- Email step 2: note every booking change, and let a one-minute job send the emails.
-- Run AFTER 20261231020000_email_notifications.sql. Safe to run twice.

create table if not exists public.email_booking_events (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  booking_id   uuid not null,
  kind         text not null check (kind in ('created','status','moved')),
  old_status   text,
  new_status   text not null,
  start_time   timestamptz not null,
  by_shop      boolean not null default false,  -- set by the admin screen when the shop made the change
  created_at   timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists email_booking_events_pending_idx on public.email_booking_events (created_at) where processed_at is null;

alter table public.email_booking_events enable row level security;
revoke all on public.email_booking_events from anon, authenticated;
grant all on public.email_booking_events to service_role;

create or replace function public.trg_note_booking_email_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_kind text; v_old text;
begin
  if tg_op = 'INSERT' then
    if new.status in ('confirmed','pending_approval') then v_kind := 'created'; end if;
  elsif new.status is distinct from old.status then
    v_old := old.status;
    if new.status in ('confirmed','pending_approval','cancelled') then v_kind := 'status'; end if;
  elsif new.start_time is distinct from old.start_time and new.status in ('confirmed','pending_approval') then
    v_old := old.status;
    v_kind := 'moved';
  end if;

  -- Only shops with email switched on, so nothing piles up for the rest.
  if v_kind is not null and exists (select 1 from public.tenant_email_settings s where s.tenant_id = new.tenant_id and s.enabled) then
    insert into public.email_booking_events (tenant_id, booking_id, kind, old_status, new_status, start_time)
    values (new.tenant_id, new.id, v_kind, v_old, new.status, new.start_time);
  end if;
  return new;
exception when others then
  -- An email must never stop a booking from being saved.
  raise warning 'booking email event not recorded: %', sqlerrm;
  return new;
end $$;
revoke all on function public.trg_note_booking_email_event() from public, anon, authenticated;

drop trigger if exists bookings_email_event on public.bookings;
create trigger bookings_email_event after insert or update of status, start_time on public.bookings
  for each row execute function public.trg_note_booking_email_event();

create or replace function public.trg_purge_email_data()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.email_booking_events where tenant_id = new.tenant_id;
  delete from public.email_send_log where tenant_id = new.tenant_id;
  delete from public.tenant_email_settings where tenant_id = new.tenant_id;
  return new;
end $$;

-- Every minute, call the app only when there is something to send.
do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('booking-emails', '* * * * *', $cmd$
      select net.http_get(
        url := 'https://system-eta-azure.vercel.app/api/cron/booking-emails',
        headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret),
        timeout_milliseconds := 60000
      )
      from vault.decrypted_secrets s
      where s.name = 'cron_secret'
        and (
          exists (select 1 from public.email_booking_events where processed_at is null)
          or exists (
            select 1 from public.bookings b
            join public.tenant_email_settings e on e.tenant_id = b.tenant_id and e.enabled
            where b.status = 'confirmed' and b.reminder_sent_at > now() - interval '10 minutes'
          )
        )
    $cmd$);
  end if;
end $do$;
