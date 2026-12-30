-- Look of a seated section: price colour and aisles. Cosmetic only; seats and sales are untouched.
create table if not exists public.event_seat_section_style (
  ticket_type_id uuid primary key references public.event_ticket_types(id) on delete cascade,
  tenant_id uuid not null,
  colour text not null default '#1d5fa8' check (colour ~ '^#[0-9a-fA-F]{6}$'),
  aisles integer[] not null default '{}'
);
alter table public.event_seat_section_style enable row level security;
revoke all on public.event_seat_section_style from anon, authenticated;
