-- Run once in Supabase SQL Editor. Order edits and inventory changes commit together.
-- Installs in either store schema if present; callable only by the server service role.
do $migration$
declare s text;
begin
  foreach s in array array['levish', 'public'] loop
    if to_regclass(format('%I.orders', s)) is null then continue; end if;
    execute format($function$
      create or replace function %1$I.edit_order_items(
        p_id uuid, p_version timestamptz, p_old_items jsonb, p_items jsonb,
        p_subtotal numeric, p_discount numeric, p_shipping text, p_total numeric, p_stock jsonb
      ) returns void language plpgsql security invoker set search_path = pg_catalog as $body$
      declare o %1$I.orders%%rowtype; change jsonb;
      begin
        select * into o from %1$I.orders where id = p_id for update;
        if not found then raise exception 'Order not found'; end if;
        if coalesce(o.updated_at, o.created_at) is distinct from p_version or o.order_items is distinct from p_old_items then
          raise exception 'Order changed. Reload it before editing.';
        end if;
        if o.status not in ('pending', 'confirmed', 'processing') or nullif(to_jsonb(o)->>'courier_tracking', '') is not null then
          raise exception 'Only unbooked orders before shipping can be edited.';
        end if;
        for change in select value from jsonb_array_elements(p_stock) order by value->>'id' loop
          update %1$I.products set variants = change->'next'
          where id = change->>'id' and variants is not distinct from change->'previous';
          if not found then raise exception 'Product stock changed. Reload and try again.'; end if;
        end loop;
        update %1$I.orders set order_items = p_items, subtotal = p_subtotal,
          discount = p_discount, shipping = p_shipping, total = p_total, updated_at = clock_timestamp()
          where id = p_id;
      end;
      $body$;
      revoke all on function %1$I.edit_order_items(uuid,timestamptz,jsonb,jsonb,numeric,numeric,text,numeric,jsonb) from public, anon, authenticated;
      grant execute on function %1$I.edit_order_items(uuid,timestamptz,jsonb,jsonb,numeric,numeric,text,numeric,jsonb) to service_role;
    $function$, s);
  end loop;
end;
$migration$;
notify pgrst, 'reload schema';
