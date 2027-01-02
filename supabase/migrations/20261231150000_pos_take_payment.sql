-- Take payment for a booking or a queue ticket: a till sale can belong to a visit, once,
-- and money already paid online for the booking comes off the amount due.
-- Needs 20261231140000_pos_void.sql first. Safe to run twice.

alter table public.pos_sales
  add column if not exists booking_id     uuid references public.bookings(id) on delete set null,
  add column if not exists queue_entry_id uuid references public.queue_entries(id) on delete set null,
  add column if not exists paid_online    numeric(12,2) not null default 0;

-- One live (not voided) sale per visit.
create unique index if not exists pos_sales_one_per_booking on public.pos_sales (booking_id) where voided_at is null;
create unique index if not exists pos_sales_one_per_entry on public.pos_sales (queue_entry_id) where voided_at is null;

-- The new arguments have defaults, so the till that is deployed now keeps working until you deploy.
drop function if exists public.create_pos_sale(uuid, uuid, uuid, jsonb, jsonb, numeric);

create or replace function public.create_pos_sale(
  p_tenant uuid, p_user uuid, p_client_ref uuid, p_lines jsonb, p_payments jsonb, p_expected_total numeric,
  p_booking uuid default null, p_queue_entry uuid default null
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
declare
  l record; v_prod products%rowtype; v_svc services%rowtype;
  v_lines jsonb := '[]'::jsonb;
  v_price numeric(12,2); v_name text;
  v_total numeric(12,2) := 0; v_paid numeric := 0;
  v_sale pos_sales%rowtype;
  v_booking uuid := p_booking; v_entry uuid := p_queue_entry;
  v_entry_booking uuid; v_status text; v_online numeric(12,2) := 0;
begin
  -- One sale at a time per shop: keeps sale numbers in order and makes the repeat check reliable.
  perform pg_advisory_xact_lock(hashtextextended('pos:' || p_tenant::text, 0));

  select * into v_sale from pos_sales where tenant_id = p_tenant and client_ref = p_client_ref;
  if found then
    return jsonb_build_object('outcome', 'ok', 'sale_number', v_sale.sale_number, 'total', v_sale.total, 'repeat', true);
  end if;

  if not module_effective(p_tenant, 'pos')
     or not exists (select 1 from tenants where id = p_tenant and status = 'active') then
    return jsonb_build_object('outcome', 'not_enabled');
  end if;

  -- A payment for a visit. A queue ticket made from a booking counts as that booking,
  -- so the same visit can't be paid once from each screen.
  if v_entry is not null then
    select booking_id, status into v_entry_booking, v_status from queue_entries where tenant_id = p_tenant and id = v_entry;
    if not found or v_status not in ('called', 'done') then
      return jsonb_build_object('outcome', 'visit_not_payable');
    end if;
    v_booking := coalesce(v_entry_booking, v_booking);
  end if;
  if v_booking is not null then
    select status into v_status from bookings where tenant_id = p_tenant and id = v_booking;
    if not found or v_status not in ('confirmed', 'completed') then
      return jsonb_build_object('outcome', 'visit_not_payable');
    end if;
    if v_entry is null then
      select id into v_entry from queue_entries
       where tenant_id = p_tenant and booking_id = v_booking and status <> 'cancelled' limit 1;
    end if;
  end if;
  select * into v_sale from pos_sales
   where tenant_id = p_tenant and voided_at is null
     and (booking_id = v_booking or queue_entry_id = v_entry)
   limit 1;
  if found then
    return jsonb_build_object('outcome', 'already_paid', 'sale_number', v_sale.sale_number);
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    return jsonb_build_object('outcome', 'empty_cart');
  end if;

  for l in
    select x.kind, x.id, sum(x.quantity) as qty
      from jsonb_to_recordset(p_lines) as x(kind text, id uuid, quantity int)
     group by x.kind, x.id
     order by x.kind, x.id
  loop
    if l.qty is null or l.qty < 1 or l.qty > 999 then
      return jsonb_build_object('outcome', 'invalid_quantity');
    end if;
    if l.kind = 'product' then
      select * into v_prod from products where tenant_id = p_tenant and id = l.id for update;
      if not found or v_prod.status <> 'active' or not v_prod.is_available then
        return jsonb_build_object('outcome', 'item_unavailable', 'name', v_prod.name);
      end if;
      if v_prod.track_inventory and v_prod.stock_quantity is not null and v_prod.stock_quantity < l.qty then
        return jsonb_build_object('outcome', 'low_stock', 'name', v_prod.name, 'stock', v_prod.stock_quantity);
      end if;
      v_price := v_prod.price; v_name := v_prod.name;
    elsif l.kind = 'service' then
      select * into v_svc from services where tenant_id = p_tenant and id = l.id and active;
      if not found then return jsonb_build_object('outcome', 'item_unavailable'); end if;
      v_price := v_svc.price; v_name := v_svc.name;
    else
      return jsonb_build_object('outcome', 'item_unavailable');
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'kind', l.kind, 'id', l.id, 'name', v_name, 'quantity', l.qty, 'unit_price', v_price, 'line_total', v_price * l.qty));
    v_total := v_total + v_price * l.qty;
  end loop;

  -- The cashier must have seen this total. A price changed since the screen loaded stops the sale.
  if p_expected_total is distinct from v_total then
    return jsonb_build_object('outcome', 'price_changed', 'total', v_total);
  end if;

  if jsonb_typeof(p_payments) is distinct from 'array' or jsonb_array_length(p_payments) > 10 then
    return jsonb_build_object('outcome', 'invalid_payment');
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_payments) as p(method text, amount numeric)
     where p.method is null or p.method not in ('cash', 'card', 'eft')
        or p.amount is null or p.amount <= 0 or p.amount <> round(p.amount, 2)
  ) then
    return jsonb_build_object('outcome', 'invalid_payment');
  end if;
  select coalesce(sum(p.amount), 0) into v_paid from jsonb_to_recordset(p_payments) as p(method text, amount numeric);
  -- Money already paid online for this booking comes off what is due at the till.
  if v_booking is not null then
    select coalesce(sum(amount), 0) into v_online from tenant_payments
     where tenant_id = p_tenant and purpose = 'booking_payment' and purpose_id = v_booking and status = 'succeeded';
    v_online := least(v_online, v_total);
  end if;
  if v_paid <> v_total - v_online then
    return jsonb_build_object('outcome', 'payment_mismatch', 'total', v_total, 'paid', v_paid);
  end if;

  insert into pos_sales (tenant_id, sale_number, client_ref, total, sold_by, booking_id, queue_entry_id, paid_online)
  values (p_tenant, (select coalesce(max(sale_number), 0) + 1 from pos_sales where tenant_id = p_tenant),
          p_client_ref, v_total, p_user, v_booking, v_entry, v_online)
  returning * into v_sale;

  insert into pos_sale_lines (tenant_id, sale_id, kind, service_id, product_id, name, quantity, unit_price, line_total)
  select p_tenant, v_sale.id, x.kind,
         case when x.kind = 'service' then x.id end, case when x.kind = 'product' then x.id end,
         x.name, x.quantity, x.unit_price, x.line_total
    from jsonb_to_recordset(v_lines) as x(kind text, id uuid, name text, quantity int, unit_price numeric, line_total numeric);

  insert into pos_sale_payments (tenant_id, sale_id, method, amount)
  select p_tenant, v_sale.id, p.method, p.amount
    from jsonb_to_recordset(p_payments) as p(method text, amount numeric);

  update products pr
     set stock_quantity = pr.stock_quantity - s.quantity, updated_at = now()
    from pos_sale_lines s
   where s.sale_id = v_sale.id and s.product_id = pr.id and pr.tenant_id = p_tenant
     and pr.track_inventory and pr.stock_quantity is not null;

  return jsonb_build_object('outcome', 'ok', 'sale_number', v_sale.sale_number, 'total', v_total,
    'booking_id', v_booking, 'queue_entry_id', v_entry);
end
$function$;

revoke all on function public.create_pos_sale(uuid, uuid, uuid, jsonb, jsonb, numeric, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_pos_sale(uuid, uuid, uuid, jsonb, jsonb, numeric, uuid, uuid) to service_role;
