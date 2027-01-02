-- Lounge is no longer sold on its own: it comes with Shisha Plus and the higher plans.
alter table public.shisha_plans add column if not exists includes_lounge boolean not null default false;
update public.shisha_plans set includes_lounge = true where key in ('plus', 'venue', 'unlimited');
