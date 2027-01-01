-- Void a till sale: the sale stays on record (with who, when and why), and its products can go back into stock.
-- Needs 20261231130000_pos_till.sql first. Safe to run twice.

alter table public.pos_sales
  add column if not exists voided_at   timestamptz,
  add column if not exists voided_by   uuid,
  add column if not exists void_reason text check (char_length(void_reason) <= 200),
  add column if not exists restocked   boolean;

create or replace function public.void_pos_sale(
  p_tenant uuid, p_user uuid, p_sale uuid, p_reason text, p_restock boolean
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_sale pos_sales%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not module_effective(p_tenant, 'pos')
     or not exists (select 1 from tenants where id = p_tenant and status = 'active') then
    return jsonb_build_object('outcome', 'not_enabled');
  end if;
  if char_length(v_reason) not between 3 and 200 then
    return jsonb_build_object('outcome', 'reason_required');
  end if;

  -- The row lock makes two voids of one sale run one after the other, so stock goes back once.
  select * into v_sale from pos_sales where tenant_id = p_tenant and id = p_sale for update;
  if not found then return jsonb_build_object('outcome', 'not_found'); end if;
  if v_sale.voided_at is not null then
    return jsonb_build_object('outcome', 'already_voided', 'sale_number', v_sale.sale_number);
  end if;

  update pos_sales
     set voided_at = now(), voided_by = p_user, void_reason = v_reason, restocked = coalesce(p_restock, false)
   where id = v_sale.id;

  if coalesce(p_restock, false) then
    update products pr
       set stock_quantity = pr.stock_quantity + s.quantity, updated_at = now()
      from pos_sale_lines s
     where s.sale_id = v_sale.id and s.product_id = pr.id and pr.tenant_id = p_tenant
       and pr.track_inventory and pr.stock_quantity is not null;
  end if;

  return jsonb_build_object('outcome', 'ok', 'sale_number', v_sale.sale_number);
end
$function$;

revoke all on function public.void_pos_sale(uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.void_pos_sale(uuid, uuid, uuid, text, boolean) to service_role;
