-- Point of sale till: counter sales of services and products, paid in one or more parts (cash / card / EFT).
-- Sales live in their own tables, apart from online `orders`, and share the same `products` stock.
-- Needs 20261231120000_register_pos_module.sql first. Safe to run twice.

create table if not exists public.pos_sales (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  sale_number integer not null,
  client_ref  uuid not null,              -- one per checkout, so a double tap cannot sell twice
  total       numeric(12,2) not null check (total >= 0),
  sold_by     uuid,
  created_at  timestamptz not null default now(),
  unique (tenant_id, client_ref),
  unique (tenant_id, sale_number)
);
create index if not exists pos_sales_tenant_created on public.pos_sales (tenant_id, created_at desc);

create table if not exists public.pos_sale_lines (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  sale_id    uuid not null references public.pos_sales(id) on delete cascade,
  kind       text not null check (kind in ('service', 'product')),
  service_id uuid references public.services(id) on delete set null,
  product_id uuid,
  name       text not null,               -- as sold, so later renames don't rewrite history
  quantity   integer not null check (quantity between 1 and 999),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(12,2) not null,
  foreign key (tenant_id, product_id) references public.products (tenant_id, id)
);
create index if not exists pos_sale_lines_sale on public.pos_sale_lines (sale_id);

create table if not exists public.pos_sale_payments (
  id        uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sale_id   uuid not null references public.pos_sales(id) on delete cascade,
  method    text not null check (method in ('cash', 'card', 'eft')),
  amount    numeric(12,2) not null check (amount > 0)
);
create index if not exists pos_sale_payments_sale on public.pos_sale_payments (sale_id);

-- Server only (service role). No policies on purpose.
alter table public.pos_sales enable row level security;
alter table public.pos_sale_lines enable row level security;
alter table public.pos_sale_payments enable row level security;
revoke all on public.pos_sales, public.pos_sale_lines, public.pos_sale_payments from anon, authenticated;

-- Saves the sale, its lines and payments and takes the stock, all or nothing.
-- The browser sends only ids, quantities and payment amounts; prices come from the database.
create or replace function public.create_pos_sale(
  p_tenant uuid, p_user uuid, p_client_ref uuid, p_lines jsonb, p_payments jsonb, p_expected_total numeric
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
declare
  l record; v_prod products%rowtype; v_svc services%rowtype;
  v_lines jsonb := '[]'::jsonb;
  v_price numeric(12,2); v_name text;
  v_total numeric(12,2) := 0; v_paid numeric := 0;
  v_sale pos_sales%rowtype;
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
  if v_paid <> v_total then
    return jsonb_build_object('outcome', 'payment_mismatch', 'total', v_total, 'paid', v_paid);
  end if;

  insert into pos_sales (tenant_id, sale_number, client_ref, total, sold_by)
  values (p_tenant, (select coalesce(max(sale_number), 0) + 1 from pos_sales where tenant_id = p_tenant),
          p_client_ref, v_total, p_user)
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

  return jsonb_build_object('outcome', 'ok', 'sale_number', v_sale.sale_number, 'total', v_total);
end
$function$;

revoke all on function public.create_pos_sale(uuid, uuid, uuid, jsonb, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.create_pos_sale(uuid, uuid, uuid, jsonb, jsonb, numeric) to service_role;
