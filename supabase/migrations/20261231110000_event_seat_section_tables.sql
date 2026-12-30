-- Table sections with chairs sold one at a time. A table is stored as a "row", so holds and sales work unchanged.
alter table public.event_seat_section_style
  add column if not exists shape text not null default 'rows' check (shape in ('rows','tables'));

create or replace function public.event_tickets_seat()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_ids text[] := string_to_array(nullif(current_setting('app.event_seat_ids', true), ''), ',');
  v_idx integer := coalesce(nullif(current_setting('app.event_seat_idx', true), ''), '0')::integer;
  v_seat public.event_seats;
  v_noun text;
begin
  if v_ids is null then return new; end if;
  if v_idx >= cardinality(v_ids) then raise exception 'No seat left for this ticket'; end if;
  select * into v_seat from public.event_seats where id = v_ids[v_idx + 1]::uuid;
  select case when st.shape = 'tables' then 'Table' end into v_noun
    from public.event_seat_section_style st where st.ticket_type_id = v_seat.ticket_type_id;
  new.seat_id := v_seat.id;
  new.seat_label := coalesce(v_noun, 'Row') || ' ' || v_seat.row_label || ' · Seat ' || v_seat.seat_label;
  perform set_config('app.event_seat_idx', (v_idx + 1)::text, true);
  delete from public.event_seat_holds where seat_id = v_seat.id;
  return new;
end $function$;
