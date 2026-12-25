-- Live booking pages: /b/<token>
-- Additive and safe to re-run. Every booking (existing and new) gets its own unguessable token, so the link can go
-- out in WhatsApp with no login. createBooking() needs no change: the column default fills the token on insert.
--
-- 32 hex chars = 122 random bits (a uuid without dashes). The token is the only credential, so it is only ever
-- looked up by exact match through the server's service-role client (app/b/[token]/data.ts), which returns a
-- trimmed-down view: first name only, no phone number.

alter table public.bookings
  add column if not exists tracking_token text not null default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists bookings_tracking_token_key on public.bookings (tracking_token);

comment on column public.bookings.tracking_token is
  'Secret for the public live booking page /b/<token>. Never log it or show it to other customers.';
