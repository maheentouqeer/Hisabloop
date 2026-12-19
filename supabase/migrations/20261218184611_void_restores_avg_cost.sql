-- Voiding a shop sale or purchase now also restores the product's weighted
-- average cost, not only its quantity. Before this, voiding a purchase left
-- the cost blended with the voided purchase's price (e.g. Rice stayed at
-- Rs. 126/kg after voiding a 25 kg @ Rs. 240 purchase instead of Rs. 120).
-- Only the body of void_business_transaction changes; signature, security
-- and grants stay the same.

create or replace function public.void_business_transaction(
  p_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tx public.transactions%rowtype;
  v_actor record;
  v_product_ids uuid[];
  v_mv record;
  v_product public.products%rowtype;
  v_rev_qty numeric(12,2);
  v_new_qty numeric(12,2);
  v_new_avg_cost numeric(12,2);
begin
  if auth.uid() is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Transaction ID is required.');
  end if;

  select *
    into v_tx
  from public.transactions t
  where t.id = p_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Transaction not found.');
  end if;

  select * into v_actor from private.require_business_actor(v_tx.workspace_id) as r;

  if v_tx.type not in ('sale', 'purchase') then
    return private.rpc_error('VALIDATION_ERROR', 'Only sale and purchase transactions can be voided with this operation.');
  end if;

  if v_tx.status = 'voided' then
    return private.rpc_error('VALIDATION_ERROR', 'Transaction is already voided.');
  end if;

  if v_tx.created_by <> v_actor.user_id and v_actor.member_role not in ('owner', 'admin') then
    return private.rpc_error('FORBIDDEN', 'Only the creator, owner, or admin can void this transaction.');
  end if;

  select array_agg(distinct sm.product_id order by sm.product_id)
    into v_product_ids
  from public.stock_movements sm
  where sm.workspace_id = v_tx.workspace_id
    and sm.transaction_id = v_tx.id
    and sm.movement_type in ('sale', 'purchase');

  if v_product_ids is not null then
    perform 1
    from public.products p
    where p.workspace_id = v_tx.workspace_id
      and p.id = any(v_product_ids)
    order by p.id
    for update;

    for v_mv in
      select sm.*
      from public.stock_movements sm
      where sm.workspace_id = v_tx.workspace_id
        and sm.transaction_id = v_tx.id
        and sm.movement_type in ('sale', 'purchase')
      order by sm.product_id, sm.id
    loop
      v_rev_qty := -v_mv.quantity;

      select *
        into v_product
      from public.products p
      where p.workspace_id = v_tx.workspace_id
        and p.id = v_mv.product_id;

      if v_product.current_qty + v_rev_qty < 0 then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Voiding would reduce stock below zero for ' || v_product.name || '.');
      end if;

      -- Undo this movement's effect on the weighted average cost too.
      -- Purchase reversal: remove its quantity at its unit cost.
      -- Sale reversal: return the quantity at the cost snapshot taken at sale.
      -- If nothing is left, or the result would not be positive (later
      -- movements at other prices), keep the current average.
      v_new_qty := v_product.current_qty + v_rev_qty;
      v_new_avg_cost := v_product.avg_unit_cost;
      if v_new_qty > 0 and v_mv.unit_cost is not null then
        v_new_avg_cost := round(
          ((v_product.current_qty * v_product.avg_unit_cost) + (v_rev_qty * v_mv.unit_cost)) / v_new_qty,
          2
        );
        if v_new_avg_cost <= 0 then
          v_new_avg_cost := v_product.avg_unit_cost;
        end if;
      end if;

      update public.products
      set current_qty = v_new_qty,
          avg_unit_cost = v_new_avg_cost
      where id = v_product.id;

      insert into public.stock_movements (
        workspace_id,
        product_id,
        movement_type,
        quantity,
        unit_cost,
        transaction_id,
        occurred_at,
        created_by,
        client_request_id
      )
      values (
        v_tx.workspace_id,
        v_product.id,
        'return',
        v_rev_qty,
        v_mv.unit_cost,
        v_tx.id,
        now(),
        v_actor.user_id,
        'void:' || v_tx.id::text || ':' || v_mv.id::text
      );
    end loop;
  end if;

  update public.transactions
  set status = 'voided',
      voided_by = v_actor.user_id,
      voided_at = now(),
      void_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = v_tx.id
  returning * into v_tx;

  return private.rpc_ok(jsonb_build_object('transaction', to_jsonb(v_tx)));
exception
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'void_business_transaction');
end;
$$;

revoke all on function public.void_business_transaction(uuid, text) from public, anon;
grant execute on function public.void_business_transaction(uuid, text) to authenticated, service_role;
