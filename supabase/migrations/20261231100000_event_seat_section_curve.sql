-- Curved rows: 0 = straight, 1 gentle, 2 medium, 3 deep. Cosmetic only.
alter table public.event_seat_section_style
  add column if not exists curve smallint not null default 0 check (curve between 0 and 3);
