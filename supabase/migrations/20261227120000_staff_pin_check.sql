-- "Is this THIS staff member's clock-in PIN?" for staff phone screens. Server (service role) only.
-- Five wrong PINs per person in 10 minutes locks them out until the window passes. The lock makes the
-- count hold even when many guesses arrive at once. Safe to run more than once.

create or replace function public.staff_pin_check(p_tenant_id uuid, p_staff_id uuid, p_pin text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_key  text := 'staffpin:' || p_tenant_id || ':' || p_staff_id;
  v_hash text;
begin
  perform pg_advisory_xact_lock(hashtext(v_key));
  if public.is_rate_limited(v_key, 5, 600) then return 'limited'; end if;

  select s.clock_in_pin_hash into v_hash from public.staff s
   where s.id = p_staff_id and s.tenant_id = p_tenant_id and s.active;
  if v_hash is null then return 'no_pin'; end if;
  if v_hash = extensions.crypt(p_pin, v_hash) then return 'ok'; end if;

  perform public.check_rate_limit(v_key, 5, 600);
  return 'wrong';
end $$;

revoke all on function public.staff_pin_check(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.staff_pin_check(uuid, uuid, text) to service_role;
