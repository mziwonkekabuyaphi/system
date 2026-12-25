-- Shisha upgrades: tips at close, coal-refill WhatsApp reminder, business-day setting, end-of-day close-out.
--
-- Safe to run more than once (every statement is IF NOT EXISTS / idempotent).
-- Run this BEFORE deploying the new code: the Shisha page now reads the new settings columns.
--
-- Nothing here changes existing rows' meaning:
--   * total_amount stays the price of the session + refills. A tip is kept separately in tip_amount,
--     so analytics, billing fees and revenue figures do not change.
--   * The reminder is OFF for every shop until a manager switches it on in Settings > Shisha settings.

-- ---------------------------------------------------------------------------
-- 1. Sessions: tip + reminder tracking
-- ---------------------------------------------------------------------------
alter table public.shisha_sessions
  add column if not exists tip_amount         numeric(10,2) not null default 0 check (tip_amount >= 0),
  -- Who the tip belongs to (the staff member's user id). Not a foreign key on purpose: a removed staff
  -- member must not block history, and the report shows "Unassigned" when the name can't be found.
  add column if not exists tip_staff_id       uuid,
  add column if not exists tip_payment_method text,
  -- Coal-refill reminder: set when the customer was messaged (claimed BEFORE sending, so two overlapping
  -- cron runs can't both send). A refill clears it, so the next round gets its own reminder.
  add column if not exists reminder_sent_at   timestamptz,
  add column if not exists reminder_status    text check (reminder_status in ('sent', 'failed'));

-- History page: newest first, per shop.
create index if not exists shisha_sessions_tenant_start_idx
  on public.shisha_sessions (tenant_id, start_time desc);

-- Reminder job: only running sessions that haven't been reminded yet.
create index if not exists shisha_sessions_reminder_due_idx
  on public.shisha_sessions (last_refill_time)
  where status = 'active' and reminder_sent_at is null;

-- ---------------------------------------------------------------------------
-- 2. Settings
-- ---------------------------------------------------------------------------
alter table public.shisha_settings
  add column if not exists tips_enabled            boolean  not null default true,
  add column if not exists refill_reminder_enabled boolean  not null default false,
  -- The lounge "day" for reports starts at this hour (shop time). 6 = a session at 1am still belongs
  -- to the night before. Use 0 for a plain midnight-to-midnight day.
  add column if not exists business_day_start_hour smallint not null default 6
    check (business_day_start_hour between 0 and 23);

-- ---------------------------------------------------------------------------
-- 3. End-of-day close-out (one saved count per shop per business day)
-- ---------------------------------------------------------------------------
create table if not exists public.shisha_day_closes (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  -- The business day this count is for, as "YYYY-MM-DD" in the shop's timezone.
  day           date not null,
  -- What staff actually counted in the till for cash, and what the system expected at that moment.
  counted_cash  numeric(10,2) not null check (counted_cash >= 0),
  expected_cash numeric(10,2) not null,
  note          text check (char_length(note) <= 300),
  closed_by     uuid,
  closed_at     timestamptz not null default now(),
  unique (tenant_id, day)
);

create index if not exists shisha_day_closes_tenant_day_idx
  on public.shisha_day_closes (tenant_id, day desc);

-- Same pattern as the other Shisha tables: the app uses the service-role client and filters by tenant_id
-- itself, so RLS is switched on with no public policy (nothing can read it through the anon key).
alter table public.shisha_day_closes enable row level security;
