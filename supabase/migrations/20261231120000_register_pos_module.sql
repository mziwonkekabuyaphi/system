-- Point of sale for Booking & Queue shops: the product list and stock take, without Order management
-- (no WhatsApp menu, no online shop, no drivers). Switched per shop by the platform admin.
-- Safe to run twice.
insert into public.modules (key, name, description, kind, switchable_by, default_on, plan_gated)
values ('pos', 'Point of sale', 'Retail products and stock for Booking & Queue shops', 'addon', 'platform', false, false)
on conflict (key) do nothing;

-- Rows in the same requirement_group are alternatives (any one is enough):
--   pos needs Booking or Queue; stock_take now needs Order management or POS.
insert into public.module_requires (module_key, requires_key, requirement_group)
values ('pos', 'booking', 1), ('pos', 'queue', 1), ('stock_take', 'pos', 1)
on conflict (module_key, requires_key) do nothing;
