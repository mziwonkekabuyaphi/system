-- Keeps a record of who ticked the Terms / Privacy box at sign-up, which version, and when.
-- Run once in Supabase > SQL Editor. Safe to run twice. It can never block a sign-up.

create table if not exists public.legal_acceptances (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,          -- no foreign key on purpose: the record stays if the account is deleted
  email       text,
  version     text not null,
  accepted_at timestamptz not null default now(),
  unique (user_id, version)
);

-- No policies: only you (dashboard / service role) can read or change it.
alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from anon, authenticated;

create or replace function public.record_legal_acceptance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'legal_version', '') <> '' then
    insert into public.legal_acceptances (user_id, email, version)
    values (new.id, new.email, left(new.raw_user_meta_data ->> 'legal_version', 40))
    on conflict (user_id, version) do nothing;
  end if;
  return new;
exception when others then
  raise warning 'record_legal_acceptance failed for %: %', new.id, sqlerrm;
  return new;
end;
$$;

revoke all on function public.record_legal_acceptance() from public, anon, authenticated;

drop trigger if exists record_legal_acceptance_on_signup on auth.users;
create trigger record_legal_acceptance_on_signup
  after insert on auth.users
  for each row execute function public.record_legal_acceptance();
