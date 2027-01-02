-- A hookah started from an occupied lounge pod points at that pod session.
alter table public.shisha_sessions
  add column if not exists lounge_session_id uuid references public.lounge_sessions(id) on delete set null;
create index if not exists shisha_sessions_lounge_session_idx
  on public.shisha_sessions (lounge_session_id) where lounge_session_id is not null;
