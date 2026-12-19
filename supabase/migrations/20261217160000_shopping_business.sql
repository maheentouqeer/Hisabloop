-- Task 4: Shopping Checkout & Business Module
-- Do not run terminal commands. Do not edit older migrations.

-- ============================================================================
-- Schema Additions: Idempotency keys on transaction_payments and stock_movements
-- ============================================================================

alter table public.transaction_payments
  add column client_request_id text check (client_request_id is null or char_length(trim(client_request_id)) > 0);

alter table public.transaction_payments
  add constraint uq_transaction_payments_workspace_req unique (workspace_id, client_request_id);

alter table public.stock_movements
  add column client_request_id text check (client_request_id is null or char_length(trim(client_request_id)) > 0);

alter table public.stock_movements
  add constraint uq_stock_movements_workspace_req unique (workspace_id, client_request_id);

-- ============================================================================
-- Private Helpers for Business Module
-- ============================================================================

create or replace function private.require_business_actor(
  p_workspace_id uuid,
  out user_id uuid,
  out member_role text,
  out currency_code text
)
returns record
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_type text;
begin
  user_id := auth.uid();
  if user_id is null then
    perform private.raise_rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Workspace ID is required.');
  end if;

  select wm.role
    into member_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = auth.uid()
    and wm.status = 'active';

  if not found then
    perform private.raise_rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if member_role = 'viewer' then
    perform private.raise_rpc_error('FORBIDDEN', 'Viewers cannot perform write operations.');
  end if;

  select w.type, w.currency_code
    into v_workspace_type, currency_code
  from public.workspaces w
  where w.id = p_workspace_id;

  if not found then
    perform private.raise_rpc_error('NOT_FOUND', 'Workspace not found.');
  end if;

  if v_workspace_type <> 'business' then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'This operation is only available for business workspaces.');
  end if;
end;
$$;

revoke all on function private.require_business_actor(uuid) from public, anon, authenticated;

create or replace function private.apply_transaction_payments(
  p_workspace_id uuid,
  p_transaction_id uuid,
  p_tx_amount numeric,
  p_payments jsonb,
  p_client_request_prefix text,
  p_paid_at timestamptz default now(),
  out payment_status text,
  out first_account_id uuid,
  out payments_json jsonb
)
returns record
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_idx int;
  v_count int;
  v_pay jsonb;
  v_account_id uuid;
  v_method text;
  v_amount numeric(12,2);
  v_total_paid numeric(12,2) := 0;
  v_acc public.accounts%rowtype;
  v_inserted public.transaction_payments%rowtype;
begin
  payments_json := '[]'::jsonb;
  first_account_id := null;

  if p_payments is null or (jsonb_typeof(p_payments) = 'array' and jsonb_array_length(p_payments) = 0) then
    payment_status := 'unpaid';
    return;
  end if;

  if jsonb_typeof(p_payments) <> 'array' then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Payments must be a JSON array.');
  end if;

  v_count := jsonb_array_length(p_payments);

  for v_idx in 0..(v_count - 1) loop
    v_pay := p_payments -> v_idx;
    if jsonb_typeof(v_pay) <> 'object' then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Each payment must be a JSON object.');
    end if;

    v_account_id := nullif(trim(coalesce(v_pay ->> 'account_id', '')), '')::uuid;
    v_method := trim(coalesce(v_pay ->> 'method', ''));
    v_amount := round(nullif(trim(coalesce(v_pay ->> 'amount', '')), '')::numeric, 2);

    if v_account_id is null then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Payment account_id is required.');
    end if;

    if v_method not in ('cash', 'card', 'bank', 'other') then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Payment method must be cash, card, bank, or other.');
    end if;

    if v_amount is null or v_amount = 'NaN'::numeric or v_amount <= 0 then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Payment amount must be greater than zero.');
    end if;

    select *
      into v_acc
    from public.accounts a
    where a.id = v_account_id
      and a.workspace_id = p_workspace_id;

    if not found then
      perform private.raise_rpc_error('NOT_FOUND', 'Payment account not found in this workspace.');
    end if;

    if not v_acc.is_active then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Payment account is inactive.');
    end if;

    if not v_acc.is_shared or v_acc.account_type = 'personal' then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Business payments must use a shared workspace account.');
    end if;

    v_total_paid := v_total_paid + v_amount;
    if v_total_paid > p_tx_amount then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Payments total cannot exceed the transaction amount.');
    end if;

    if first_account_id is null then
      first_account_id := v_account_id;
    end if;

    insert into public.transaction_payments (
      workspace_id,
      transaction_id,
      account_id,
      method,
      amount,
      paid_at,
      client_request_id
    )
    values (
      p_workspace_id,
      p_transaction_id,
      v_account_id,
      v_method,
      v_amount,
      coalesce(p_paid_at, now()),
      p_client_request_prefix || ':pay:' || v_idx::text
    )
    returning * into v_inserted;

    payments_json := payments_json || jsonb_build_array(to_jsonb(v_inserted));
  end loop;

  if v_total_paid = 0 then
    payment_status := 'unpaid';
  elsif v_total_paid < p_tx_amount then
    payment_status := 'partial';
  else
    payment_status := 'paid';
  end if;
end;
$$;

revoke all on function private.apply_transaction_payments(uuid, uuid, numeric, jsonb, text, timestamptz) from public, anon, authenticated;

-- ============================================================================
-- RPC 1: complete_shopping_trip
-- ============================================================================

create or replace function public.complete_shopping_trip(
  p_list_id uuid,
  p_items jsonb,
  p_account_id uuid,
  p_actual_total numeric,
  p_receipt_id uuid,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_client_request_id text;
  v_list public.grocery_lists%rowtype;
  v_workspace_type text;
  v_account public.accounts%rowtype;
  v_existing_tx public.transactions%rowtype;
  v_existing_trip public.shopping_trips%rowtype;
  v_groceries_cat_id uuid;
  v_idx int;
  v_count int;
  v_item jsonb;
  v_item_id uuid;
  v_item_status text;
  v_actual_price numeric(12,2);
  v_substitute_name text;
  v_estimated_total numeric(12,2);
  v_res record;
  v_trip public.shopping_trips%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_list_id is null or p_account_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'List ID and account ID are required.');
  end if;

  if p_actual_total is null or p_actual_total = 'NaN'::numeric or p_actual_total <= 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Actual total must be greater than zero.');
  end if;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into v_list
  from public.grocery_lists gl
  where gl.id = p_list_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Grocery list not found.');
  end if;

  if not private.has_role(v_list.workspace_id, array['owner', 'admin', 'member']) then
    return private.rpc_error('FORBIDDEN', 'Only owner, admin, or member can complete a shopping trip.');
  end if;

  select w.type
    into v_workspace_type
  from public.workspaces w
  where w.id = v_list.workspace_id;

  if v_workspace_type <> 'home' then
    return private.rpc_error('VALIDATION_ERROR', 'Shopping trips are only available in home workspaces.');
  end if;

  -- Idempotency check before status check
  select *
    into v_existing_tx
  from public.transactions t
  where t.workspace_id = v_list.workspace_id
    and t.created_by = v_user_id
    and t.client_request_id = v_client_request_id;

  if found then
    select *
      into v_existing_trip
    from public.shopping_trips st
    where st.workspace_id = v_list.workspace_id
      and st.transaction_id = v_existing_tx.id
      and st.list_id = v_list.id
    limit 1;

    return private.rpc_ok(
      jsonb_build_object(
        'trip', to_jsonb(v_existing_trip),
        'transaction', to_jsonb(v_existing_tx),
        'list', to_jsonb(v_list),
        'duplicate', true
      )
    );
  end if;

  if v_list.status in ('completed', 'archived') then
    return private.rpc_error('VALIDATION_ERROR', 'Grocery list is already completed or archived.');
  end if;

  select *
    into v_account
  from public.accounts a
  where a.id = p_account_id
    and a.workspace_id = v_list.workspace_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Account not found in this workspace.');
  end if;

  if not v_account.is_active then
    return private.rpc_error('VALIDATION_ERROR', 'Account is inactive.');
  end if;

  if not v_account.is_shared or v_account.account_type = 'personal' then
    return private.rpc_error('VALIDATION_ERROR', 'Shopping trips must use a shared workspace account.');
  end if;

  if p_receipt_id is not null then
    if not exists (
      select 1
      from public.receipts r
      where r.workspace_id = v_list.workspace_id
        and r.id = p_receipt_id
    ) then
      return private.rpc_error('NOT_FOUND', 'Receipt not found in this workspace.');
    end if;
  end if;

  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Items must be a JSON array.');
    end if;

    v_count := jsonb_array_length(p_items);
    for v_idx in 0..(v_count - 1) loop
      v_item := p_items -> v_idx;
      if jsonb_typeof(v_item) <> 'object' then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Each item must be a JSON object.');
      end if;

      v_item_id := nullif(trim(coalesce(v_item ->> 'item_id', '')), '')::uuid;
      v_item_status := trim(coalesce(v_item ->> 'status', ''));
      v_actual_price := case
        when nullif(trim(coalesce(v_item ->> 'actual_price', '')), '') is null then null
        else round((v_item ->> 'actual_price')::numeric, 2)
      end;
      v_substitute_name := nullif(trim(coalesce(v_item ->> 'substitute_name', '')), '');

      if v_item_id is null then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Each item requires item_id.');
      end if;

      if v_item_status not in ('needed', 'purchased', 'unavailable', 'substituted') then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Invalid grocery item status.');
      end if;

      if v_actual_price is not null and (v_actual_price = 'NaN'::numeric or v_actual_price < 0) then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Item actual_price must be zero or greater.');
      end if;

      update public.grocery_items
      set status = v_item_status,
          actual_price = coalesce(v_actual_price, actual_price),
          substitute_name = coalesce(v_substitute_name, substitute_name),
          updated_by = v_user_id
      where id = v_item_id
        and workspace_id = v_list.workspace_id
        and list_id = v_list.id;

      if not found then
        perform private.raise_rpc_error('NOT_FOUND', 'Grocery item not found on this list.');
      end if;
    end loop;
  end if;

  select coalesce(sum(coalesce(gi.estimated_price, 0) * gi.quantity), 0)::numeric(12,2)
    into v_estimated_total
  from public.grocery_items gi
  where gi.workspace_id = v_list.workspace_id
    and gi.list_id = v_list.id;

  select c.id
    into v_groceries_cat_id
  from public.categories c
  where c.workspace_id is null
    and c.mode = 'home'
    and c.transaction_type = 'expense'
    and c.name = 'Groceries'
  limit 1;

  if not found then
    perform private.raise_rpc_error('NOT_FOUND', 'Default Groceries category not found.');
  end if;

  select *
    into v_res
  from private.insert_transaction(
    v_list.workspace_id,
    'expense',
    round(p_actual_total, 2),
    p_account_id,
    null,
    v_groceries_cat_id,
    now(),
    'Shopping: ' || v_list.name,
    'workspace',
    v_client_request_id,
    'shopping',
    p_receipt_id,
    null
  ) as r;

  insert into public.shopping_trips (
    workspace_id,
    list_id,
    shopper_id,
    estimated_total,
    actual_total,
    payment_account_id,
    receipt_id,
    transaction_id,
    status,
    completed_at
  )
  values (
    v_list.workspace_id,
    v_list.id,
    v_user_id,
    v_estimated_total,
    round(p_actual_total, 2),
    p_account_id,
    p_receipt_id,
    (v_res.tx).id,
    'completed',
    now()
  )
  returning * into v_trip;

  update public.grocery_lists
  set status = 'completed'
  where id = v_list.id
  returning * into v_list;

  return private.rpc_ok(
    jsonb_build_object(
      'trip', to_jsonb(v_trip),
      'transaction', to_jsonb(v_res.tx),
      'list', to_jsonb(v_list),
      'duplicate', false
    )
  );
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Invalid field value in shopping trip.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'complete_shopping_trip');
end;
$$;

revoke all on function public.complete_shopping_trip(uuid, jsonb, uuid, numeric, uuid, text) from public, anon;
grant execute on function public.complete_shopping_trip(uuid, jsonb, uuid, numeric, uuid, text) to authenticated, service_role;

-- ============================================================================
-- RPC 2: create_sale
-- ============================================================================

create or replace function public.create_sale(
  p_workspace_id uuid,
  p_items jsonb,
  p_amount numeric,
  p_payments jsonb,
  p_party_name text,
  p_occurred_at timestamptz,
  p_description text,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor record;
  v_client_request_id text;
  v_tx public.transactions%rowtype;
  v_has_items boolean := false;
  v_total_amount numeric(12,2) := 0;
  v_occurred_at timestamptz;
  v_idx int;
  v_count int;
  v_item jsonb;
  v_product_ids uuid[] := '{}';
  v_product_id uuid;
  v_product public.products%rowtype;
  v_qty numeric(12,2);
  v_unit_price numeric(12,2);
  v_unit text;
  v_name text;
  v_unit_cost numeric(12,2);
  v_items_json jsonb := '[]'::jsonb;
  v_sale_item public.sale_items%rowtype;
  v_pay_res record;
  v_existing_items jsonb;
  v_existing_payments jsonb;
begin
  select * into v_actor from private.require_business_actor(p_workspace_id) as r;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into v_tx
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.created_by = v_actor.user_id
    and t.client_request_id = v_client_request_id;

  if found then
    select coalesce(jsonb_agg(to_jsonb(si) order by si.created_at, si.id), '[]'::jsonb)
      into v_existing_items
    from public.sale_items si
    where si.workspace_id = p_workspace_id
      and si.transaction_id = v_tx.id;

    select coalesce(jsonb_agg(to_jsonb(tp) order by tp.created_at, tp.id), '[]'::jsonb)
      into v_existing_payments
    from public.transaction_payments tp
    where tp.workspace_id = p_workspace_id
      and tp.transaction_id = v_tx.id;

    return private.rpc_ok(
      jsonb_build_object(
        'transaction', to_jsonb(v_tx),
        'items', v_existing_items,
        'payments', v_existing_payments,
        'duplicate', true
      )
    );
  end if;

  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' then
      return private.rpc_error('VALIDATION_ERROR', 'Items must be a JSON array.');
    end if;
    v_has_items := jsonb_array_length(p_items) > 0;
  end if;

  if v_has_items then
    v_count := jsonb_array_length(p_items);
    for v_idx in 0..(v_count - 1) loop
      v_item := p_items -> v_idx;
      if jsonb_typeof(v_item) <> 'object' then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Each item must be a JSON object.');
      end if;

      v_qty := round(nullif(trim(coalesce(v_item ->> 'quantity', '')), '')::numeric, 2);
      v_unit_price := round(nullif(trim(coalesce(v_item ->> 'unit_price', '')), '')::numeric, 2);
      v_product_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '')::uuid;

      if v_qty is null or v_qty = 'NaN'::numeric or v_qty <= 0 then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Item quantity must be greater than zero.');
      end if;
      if v_unit_price is null or v_unit_price = 'NaN'::numeric or v_unit_price < 0 then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Item unit_price must be zero or greater.');
      end if;

      v_total_amount := v_total_amount + round(v_qty * v_unit_price, 2);
      if v_product_id is not null then
        v_product_ids := array_append(v_product_ids, v_product_id);
      end if;
    end loop;

    if v_total_amount <= 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Sale total must be greater than zero.');
    end if;
  else
    if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Sale amount must be greater than zero.');
    end if;
    v_total_amount := round(p_amount, 2);
  end if;

  -- Lock products in id order
  if array_length(v_product_ids, 1) is not null then
    perform 1
    from public.products p
    where p.workspace_id = p_workspace_id
      and p.id = any(v_product_ids)
    order by p.id
    for update;
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  insert into public.transactions (
    workspace_id,
    account_id,
    created_by,
    type,
    amount,
    currency_code,
    occurred_at,
    description,
    party_name,
    payment_status,
    visibility,
    status,
    source,
    client_request_id
  )
  values (
    p_workspace_id,
    null,
    v_actor.user_id,
    'sale',
    v_total_amount,
    v_actor.currency_code,
    v_occurred_at,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_party_name, '')), ''),
    'unpaid',
    'workspace',
    'confirmed',
    'manual',
    v_client_request_id
  )
  returning * into v_tx;

  select * into v_pay_res
  from private.apply_transaction_payments(
    p_workspace_id,
    v_tx.id,
    v_total_amount,
    p_payments,
    v_client_request_id,
    v_occurred_at
  ) as r;

  update public.transactions
  set payment_status = v_pay_res.payment_status,
      account_id = v_pay_res.first_account_id
  where id = v_tx.id
  returning * into v_tx;

  if v_has_items then
    for v_idx in 0..(v_count - 1) loop
      v_item := p_items -> v_idx;
      v_product_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '')::uuid;
      v_qty := round((v_item ->> 'quantity')::numeric, 2);
      v_unit_price := round((v_item ->> 'unit_price')::numeric, 2);
      v_name := trim(coalesce(v_item ->> 'name', ''));
      v_unit := trim(coalesce(v_item ->> 'unit', ''));
      v_unit_cost := null;

      if v_product_id is not null then
        select *
          into v_product
        from public.products p
        where p.workspace_id = p_workspace_id
          and p.id = v_product_id;

        if not found then
          perform private.raise_rpc_error('NOT_FOUND', 'Product not found in this workspace.');
        end if;

        if v_product.current_qty < v_qty then
          perform private.raise_rpc_error('VALIDATION_ERROR', 'Insufficient stock for product ' || v_product.name || '.');
        end if;

        if v_name = '' then
          v_name := v_product.name;
        end if;
        if v_unit = '' then
          v_unit := v_product.unit;
        end if;
        v_unit_cost := case when v_product.avg_unit_cost > 0 then v_product.avg_unit_cost else null end;

        update public.products
        set current_qty = current_qty - v_qty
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
          p_workspace_id,
          v_product.id,
          'sale',
          -v_qty,
          v_unit_cost,
          v_tx.id,
          v_occurred_at,
          v_actor.user_id,
          v_client_request_id || ':sm:' || v_idx::text
        );
      else
        if v_name = '' then
          perform private.raise_rpc_error('VALIDATION_ERROR', 'Item name is required when product_id is not provided.');
        end if;
        if v_unit = '' then
          v_unit := 'pcs';
        end if;
      end if;

      insert into public.sale_items (
        workspace_id,
        transaction_id,
        product_id,
        name,
        quantity,
        unit,
        unit_price,
        unit_cost
      )
      values (
        p_workspace_id,
        v_tx.id,
        v_product_id,
        v_name,
        v_qty,
        v_unit,
        v_unit_price,
        v_unit_cost
      )
      returning * into v_sale_item;

      v_items_json := v_items_json || jsonb_build_array(to_jsonb(v_sale_item));
    end loop;
  end if;

  return private.rpc_ok(
    jsonb_build_object(
      'transaction', to_jsonb(v_tx),
      'items', v_items_json,
      'payments', v_pay_res.payments_json,
      'duplicate', false
    )
  );
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Invalid field value in sale.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'create_sale');
end;
$$;

revoke all on function public.create_sale(uuid, jsonb, numeric, jsonb, text, timestamptz, text, text) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, numeric, jsonb, text, timestamptz, text, text) to authenticated, service_role;

-- ============================================================================
-- RPC 3: create_purchase
-- ============================================================================

create or replace function public.create_purchase(
  p_workspace_id uuid,
  p_items jsonb,
  p_amount numeric,
  p_payments jsonb,
  p_party_name text,
  p_occurred_at timestamptz,
  p_description text,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor record;
  v_client_request_id text;
  v_tx public.transactions%rowtype;
  v_has_items boolean := false;
  v_total_amount numeric(12,2) := 0;
  v_occurred_at timestamptz;
  v_idx int;
  v_count int;
  v_item jsonb;
  v_product_ids uuid[] := '{}';
  v_product_id uuid;
  v_product public.products%rowtype;
  v_qty numeric(12,2);
  v_unit_price numeric(12,2);
  v_unit text;
  v_name text;
  v_new_qty numeric(12,2);
  v_new_avg_cost numeric(12,2);
  v_items_json jsonb := '[]'::jsonb;
  v_purchase_item public.purchase_items%rowtype;
  v_pay_res record;
  v_existing_items jsonb;
  v_existing_payments jsonb;
begin
  select * into v_actor from private.require_business_actor(p_workspace_id) as r;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into v_tx
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.created_by = v_actor.user_id
    and t.client_request_id = v_client_request_id;

  if found then
    select coalesce(jsonb_agg(to_jsonb(pi) order by pi.created_at, pi.id), '[]'::jsonb)
      into v_existing_items
    from public.purchase_items pi
    where pi.workspace_id = p_workspace_id
      and pi.transaction_id = v_tx.id;

    select coalesce(jsonb_agg(to_jsonb(tp) order by tp.created_at, tp.id), '[]'::jsonb)
      into v_existing_payments
    from public.transaction_payments tp
    where tp.workspace_id = p_workspace_id
      and tp.transaction_id = v_tx.id;

    return private.rpc_ok(
      jsonb_build_object(
        'transaction', to_jsonb(v_tx),
        'items', v_existing_items,
        'payments', v_existing_payments,
        'duplicate', true
      )
    );
  end if;

  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' then
      return private.rpc_error('VALIDATION_ERROR', 'Items must be a JSON array.');
    end if;
    v_has_items := jsonb_array_length(p_items) > 0;
  end if;

  if v_has_items then
    v_count := jsonb_array_length(p_items);
    for v_idx in 0..(v_count - 1) loop
      v_item := p_items -> v_idx;
      if jsonb_typeof(v_item) <> 'object' then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Each item must be a JSON object.');
      end if;

      v_qty := round(nullif(trim(coalesce(v_item ->> 'quantity', '')), '')::numeric, 2);
      v_unit_price := round(nullif(trim(coalesce(v_item ->> 'unit_price', '')), '')::numeric, 2);
      v_product_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '')::uuid;

      if v_qty is null or v_qty = 'NaN'::numeric or v_qty <= 0 then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Item quantity must be greater than zero.');
      end if;
      if v_unit_price is null or v_unit_price = 'NaN'::numeric or v_unit_price < 0 then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Item unit_price must be zero or greater.');
      end if;

      v_total_amount := v_total_amount + round(v_qty * v_unit_price, 2);
      if v_product_id is not null then
        v_product_ids := array_append(v_product_ids, v_product_id);
      end if;
    end loop;

    if v_total_amount <= 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Purchase total must be greater than zero.');
    end if;
  else
    if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Purchase amount must be greater than zero.');
    end if;
    v_total_amount := round(p_amount, 2);
  end if;

  -- Lock products in id order
  if array_length(v_product_ids, 1) is not null then
    perform 1
    from public.products p
    where p.workspace_id = p_workspace_id
      and p.id = any(v_product_ids)
    order by p.id
    for update;
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  insert into public.transactions (
    workspace_id,
    account_id,
    created_by,
    type,
    amount,
    currency_code,
    occurred_at,
    description,
    party_name,
    payment_status,
    visibility,
    status,
    source,
    client_request_id
  )
  values (
    p_workspace_id,
    null,
    v_actor.user_id,
    'purchase',
    v_total_amount,
    v_actor.currency_code,
    v_occurred_at,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_party_name, '')), ''),
    'unpaid',
    'workspace',
    'confirmed',
    'manual',
    v_client_request_id
  )
  returning * into v_tx;

  select * into v_pay_res
  from private.apply_transaction_payments(
    p_workspace_id,
    v_tx.id,
    v_total_amount,
    p_payments,
    v_client_request_id,
    v_occurred_at
  ) as r;

  update public.transactions
  set payment_status = v_pay_res.payment_status,
      account_id = v_pay_res.first_account_id
  where id = v_tx.id
  returning * into v_tx;

  if v_has_items then
    for v_idx in 0..(v_count - 1) loop
      v_item := p_items -> v_idx;
      v_product_id := nullif(trim(coalesce(v_item ->> 'product_id', '')), '')::uuid;
      v_qty := round((v_item ->> 'quantity')::numeric, 2);
      v_unit_price := round((v_item ->> 'unit_price')::numeric, 2);
      v_name := trim(coalesce(v_item ->> 'name', ''));
      v_unit := trim(coalesce(v_item ->> 'unit', ''));

      if v_product_id is not null then
        select *
          into v_product
        from public.products p
        where p.workspace_id = p_workspace_id
          and p.id = v_product_id;

        if not found then
          perform private.raise_rpc_error('NOT_FOUND', 'Product not found in this workspace.');
        end if;

        if v_name = '' then
          v_name := v_product.name;
        end if;
        if v_unit = '' then
          v_unit := v_product.unit;
        end if;

        v_new_qty := v_product.current_qty + v_qty;
        if v_product.avg_unit_cost = 0 then
          v_new_avg_cost := v_unit_price;
        else
          v_new_avg_cost := round(((v_product.current_qty * v_product.avg_unit_cost) + (v_qty * v_unit_price)) / v_new_qty, 2);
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
          p_workspace_id,
          v_product.id,
          'purchase',
          v_qty,
          v_unit_price,
          v_tx.id,
          v_occurred_at,
          v_actor.user_id,
          v_client_request_id || ':sm:' || v_idx::text
        );
      else
        if v_name = '' then
          perform private.raise_rpc_error('VALIDATION_ERROR', 'Item name is required when product_id is not provided.');
        end if;
        if v_unit = '' then
          v_unit := 'pcs';
        end if;
      end if;

      insert into public.purchase_items (
        workspace_id,
        transaction_id,
        product_id,
        name,
        quantity,
        unit,
        unit_price
      )
      values (
        p_workspace_id,
        v_tx.id,
        v_product_id,
        v_name,
        v_qty,
        v_unit,
        v_unit_price
      )
      returning * into v_purchase_item;

      v_items_json := v_items_json || jsonb_build_array(to_jsonb(v_purchase_item));
    end loop;
  end if;

  return private.rpc_ok(
    jsonb_build_object(
      'transaction', to_jsonb(v_tx),
      'items', v_items_json,
      'payments', v_pay_res.payments_json,
      'duplicate', false
    )
  );
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Invalid field value in purchase.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'create_purchase');
end;
$$;

revoke all on function public.create_purchase(uuid, jsonb, numeric, jsonb, text, timestamptz, text, text) from public, anon;
grant execute on function public.create_purchase(uuid, jsonb, numeric, jsonb, text, timestamptz, text, text) to authenticated, service_role;

-- ============================================================================
-- RPC 4: create_operating_expense
-- ============================================================================

create or replace function public.create_operating_expense(
  p_workspace_id uuid,
  p_amount numeric,
  p_category_id uuid,
  p_payments jsonb,
  p_party_name text,
  p_occurred_at timestamptz,
  p_description text,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor record;
  v_client_request_id text;
  v_tx public.transactions%rowtype;
  v_amount numeric(12,2);
  v_occurred_at timestamptz;
  v_cat_workspace_id uuid;
  v_cat_mode text;
  v_cat_tx_type text;
  v_cat_active boolean;
  v_pay_res record;
  v_existing_payments jsonb;
begin
  select * into v_actor from private.require_business_actor(p_workspace_id) as r;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into v_tx
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.created_by = v_actor.user_id
    and t.client_request_id = v_client_request_id;

  if found then
    select coalesce(jsonb_agg(to_jsonb(tp) order by tp.created_at, tp.id), '[]'::jsonb)
      into v_existing_payments
    from public.transaction_payments tp
    where tp.workspace_id = p_workspace_id
      and tp.transaction_id = v_tx.id;

    return private.rpc_ok(
      jsonb_build_object(
        'transaction', to_jsonb(v_tx),
        'payments', v_existing_payments,
        'duplicate', true
      )
    );
  end if;

  if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Amount must be greater than zero.');
  end if;
  v_amount := round(p_amount, 2);

  if p_category_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Category ID is required.');
  end if;

  select c.workspace_id, c.mode, c.transaction_type, c.is_active
    into v_cat_workspace_id, v_cat_mode, v_cat_tx_type, v_cat_active
  from public.categories c
  where c.id = p_category_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Category not found.');
  end if;

  if not v_cat_active then
    return private.rpc_error('VALIDATION_ERROR', 'Category is inactive.');
  end if;

  if v_cat_workspace_id is not null and v_cat_workspace_id <> p_workspace_id then
    return private.rpc_error('VALIDATION_ERROR', 'Category does not belong to this workspace.');
  end if;

  if v_cat_mode <> 'business' or v_cat_tx_type <> 'operating_expense' then
    return private.rpc_error('VALIDATION_ERROR', 'Category must be a business operating_expense category.');
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  insert into public.transactions (
    workspace_id,
    account_id,
    created_by,
    type,
    amount,
    currency_code,
    category_id,
    occurred_at,
    description,
    party_name,
    payment_status,
    visibility,
    status,
    source,
    client_request_id
  )
  values (
    p_workspace_id,
    null,
    v_actor.user_id,
    'operating_expense',
    v_amount,
    v_actor.currency_code,
    p_category_id,
    v_occurred_at,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_party_name, '')), ''),
    'unpaid',
    'workspace',
    'confirmed',
    'manual',
    v_client_request_id
  )
  returning * into v_tx;

  select * into v_pay_res
  from private.apply_transaction_payments(
    p_workspace_id,
    v_tx.id,
    v_amount,
    p_payments,
    v_client_request_id,
    v_occurred_at
  ) as r;

  update public.transactions
  set payment_status = v_pay_res.payment_status,
      account_id = v_pay_res.first_account_id
  where id = v_tx.id
  returning * into v_tx;

  return private.rpc_ok(
    jsonb_build_object(
      'transaction', to_jsonb(v_tx),
      'payments', v_pay_res.payments_json,
      'duplicate', false
    )
  );
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Amount is out of range.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'create_operating_expense');
end;
$$;

revoke all on function public.create_operating_expense(uuid, numeric, uuid, jsonb, text, timestamptz, text, text) from public, anon;
grant execute on function public.create_operating_expense(uuid, numeric, uuid, jsonb, text, timestamptz, text, text) to authenticated, service_role;

-- ============================================================================
-- RPC 5: add_payment
-- ============================================================================

create or replace function public.add_payment(
  p_transaction_id uuid,
  p_account_id uuid,
  p_method text,
  p_amount numeric,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tx public.transactions%rowtype;
  v_actor record;
  v_client_request_id text;
  v_existing_payment public.transaction_payments%rowtype;
  v_acc public.accounts%rowtype;
  v_amount numeric(12,2);
  v_paid_so_far numeric(12,2);
  v_new_total numeric(12,2);
  v_new_status text;
  v_payment public.transaction_payments%rowtype;
begin
  if auth.uid() is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_transaction_id is null or p_account_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Transaction ID and account ID are required.');
  end if;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  if p_method is null or p_method not in ('cash', 'card', 'bank', 'other') then
    return private.rpc_error('VALIDATION_ERROR', 'Payment method must be cash, card, bank, or other.');
  end if;

  if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Payment amount must be greater than zero.');
  end if;
  v_amount := round(p_amount, 2);

  select *
    into v_tx
  from public.transactions t
  where t.id = p_transaction_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Transaction not found.');
  end if;

  select * into v_actor from private.require_business_actor(v_tx.workspace_id) as r;

  if v_tx.status <> 'confirmed' then
    return private.rpc_error('VALIDATION_ERROR', 'Cannot add payment to a voided transaction.');
  end if;

  if v_tx.type not in ('sale', 'purchase', 'operating_expense') then
    return private.rpc_error('VALIDATION_ERROR', 'Payments are only supported for sale, purchase, and operating_expense.');
  end if;

  select *
    into v_existing_payment
  from public.transaction_payments tp
  where tp.workspace_id = v_tx.workspace_id
    and tp.client_request_id = v_client_request_id;

  if found then
    return private.rpc_ok(
      jsonb_build_object(
        'payment', to_jsonb(v_existing_payment),
        'transaction', to_jsonb(v_tx),
        'duplicate', true
      )
    );
  end if;

  select *
    into v_acc
  from public.accounts a
  where a.id = p_account_id
    and a.workspace_id = v_tx.workspace_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Account not found in this workspace.');
  end if;

  if not v_acc.is_active then
    return private.rpc_error('VALIDATION_ERROR', 'Account is inactive.');
  end if;

  if not v_acc.is_shared or v_acc.account_type = 'personal' then
    return private.rpc_error('VALIDATION_ERROR', 'Business payments must use a shared workspace account.');
  end if;

  select coalesce(sum(tp.amount), 0)::numeric(12,2)
    into v_paid_so_far
  from public.transaction_payments tp
  where tp.workspace_id = v_tx.workspace_id
    and tp.transaction_id = v_tx.id;

  v_new_total := v_paid_so_far + v_amount;
  if v_new_total > v_tx.amount then
    return private.rpc_error('VALIDATION_ERROR', 'Payments total cannot exceed the transaction amount.');
  end if;

  insert into public.transaction_payments (
    workspace_id,
    transaction_id,
    account_id,
    method,
    amount,
    paid_at,
    client_request_id
  )
  values (
    v_tx.workspace_id,
    v_tx.id,
    p_account_id,
    p_method,
    v_amount,
    now(),
    v_client_request_id
  )
  returning * into v_payment;

  v_new_status := case when v_new_total = v_tx.amount then 'paid' else 'partial' end;

  update public.transactions
  set payment_status = v_new_status,
      account_id = coalesce(account_id, p_account_id)
  where id = v_tx.id
  returning * into v_tx;

  return private.rpc_ok(
    jsonb_build_object(
      'payment', to_jsonb(v_payment),
      'transaction', to_jsonb(v_tx),
      'duplicate', false
    )
  );
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Payment amount is out of range.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'add_payment');
end;
$$;

revoke all on function public.add_payment(uuid, uuid, text, numeric, text) from public, anon;
grant execute on function public.add_payment(uuid, uuid, text, numeric, text) to authenticated, service_role;

-- ============================================================================
-- RPC 6: void_business_transaction
-- ============================================================================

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

      update public.products
      set current_qty = current_qty + v_rev_qty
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

-- ============================================================================
-- RPC 7: adjust_stock
-- ============================================================================

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_quantity numeric,
  p_unit_cost numeric,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_actor record;
  v_client_request_id text;
  v_qty numeric(12,2);
  v_unit_cost numeric(12,2);
  v_existing_mv public.stock_movements%rowtype;
  v_movement public.stock_movements%rowtype;
  v_new_qty numeric(12,2);
  v_new_avg_cost numeric(12,2);
begin
  if auth.uid() is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_product_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Product ID is required.');
  end if;

  if p_quantity is null or p_quantity = 'NaN'::numeric or round(p_quantity, 2) = 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Adjustment quantity must be non-zero.');
  end if;
  v_qty := round(p_quantity, 2);

  if p_unit_cost is not null then
    if p_unit_cost = 'NaN'::numeric or p_unit_cost < 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Unit cost must be zero or greater.');
    end if;
    v_unit_cost := round(p_unit_cost, 2);
  else
    v_unit_cost := null;
  end if;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into v_product
  from public.products p
  where p.id = p_product_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Product not found.');
  end if;

  select * into v_actor from private.require_business_actor(v_product.workspace_id) as r;

  if v_actor.member_role not in ('owner', 'admin') then
    return private.rpc_error('FORBIDDEN', 'Only workspace owner or admin can adjust stock.');
  end if;

  select *
    into v_existing_mv
  from public.stock_movements sm
  where sm.workspace_id = v_product.workspace_id
    and sm.client_request_id = v_client_request_id;

  if found then
    return private.rpc_ok(
      jsonb_build_object(
        'product', to_jsonb(v_product),
        'movement', to_jsonb(v_existing_mv),
        'duplicate', true
      )
    );
  end if;

  v_new_qty := v_product.current_qty + v_qty;
  if v_new_qty < 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Stock cannot go below zero.');
  end if;

  if v_qty > 0 and v_unit_cost is not null then
    if v_product.avg_unit_cost = 0 then
      v_new_avg_cost := v_unit_cost;
    else
      v_new_avg_cost := round(((v_product.current_qty * v_product.avg_unit_cost) + (v_qty * v_unit_cost)) / v_new_qty, 2);
    end if;
  else
    v_new_avg_cost := v_product.avg_unit_cost;
  end if;

  update public.products
  set current_qty = v_new_qty,
      avg_unit_cost = v_new_avg_cost
  where id = v_product.id
  returning * into v_product;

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
    v_product.workspace_id,
    v_product.id,
    'adjustment',
    v_qty,
    v_unit_cost,
    null,
    now(),
    v_actor.user_id,
    v_client_request_id
  )
  returning * into v_movement;

  return private.rpc_ok(
    jsonb_build_object(
      'product', to_jsonb(v_product),
      'movement', to_jsonb(v_movement),
      'duplicate', false
    )
  );
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Quantity or unit cost is out of range.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'adjust_stock');
end;
$$;

revoke all on function public.adjust_stock(uuid, numeric, numeric, text) from public, anon;
grant execute on function public.adjust_stock(uuid, numeric, numeric, text) to authenticated, service_role;

-- ============================================================================
-- RPC 8: get_business_summary
-- ============================================================================

create or replace function public.get_business_summary(
  p_workspace_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_workspace_type text;
  v_revenue numeric(12,2);
  v_cash_received numeric(12,2);
  v_digital_received numeric(12,2);
  v_receivables numeric(12,2);
  v_payables numeric(12,2);
  v_purchases numeric(12,2);
  v_operating_expenses numeric(12,2);
  v_opex_categories jsonb;
  v_data_complete boolean;
  v_cogs numeric(12,2);
  v_gross_profit numeric(12,2);
  v_operating_profit numeric(12,2);
  v_low_stock jsonb;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null or p_from is null or p_to is null then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace ID, from date, and to date are required.');
  end if;

  if p_to < p_from then
    return private.rpc_error('VALIDATION_ERROR', 'End date must be on or after start date.');
  end if;

  if not private.is_member(p_workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  select w.type
    into v_workspace_type
  from public.workspaces w
  where w.id = p_workspace_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Workspace not found.');
  end if;

  if v_workspace_type <> 'business' then
    return private.rpc_error('VALIDATION_ERROR', 'Business summary is only available for business workspaces.');
  end if;

  -- Revenue, purchases, operating expenses in period (Asia/Karachi)
  select
    coalesce(sum(t.amount) filter (where t.type = 'sale'), 0)::numeric(12,2),
    coalesce(sum(t.amount) filter (where t.type = 'purchase'), 0)::numeric(12,2),
    coalesce(sum(t.amount) filter (where t.type = 'operating_expense'), 0)::numeric(12,2)
    into v_revenue, v_purchases, v_operating_expenses
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.type in ('sale', 'purchase', 'operating_expense')
    and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to;

  -- Cash & digital received from sale payments in period
  select
    coalesce(sum(tp.amount) filter (where tp.method = 'cash'), 0)::numeric(12,2),
    coalesce(sum(tp.amount) filter (where tp.method in ('card', 'bank', 'other')), 0)::numeric(12,2)
    into v_cash_received, v_digital_received
  from public.transaction_payments tp
  join public.transactions t
    on t.workspace_id = tp.workspace_id
    and t.id = tp.transaction_id
  where tp.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.type = 'sale'
    and (tp.paid_at at time zone 'Asia/Karachi')::date between p_from and p_to;

  -- Current receivables (unpaid/partial confirmed sales) and payables (unpaid/partial confirmed purchases + opex)
  select
    coalesce(sum(greatest(t.amount - coalesce(paid.total_paid, 0), 0)) filter (where t.type = 'sale'), 0)::numeric(12,2),
    coalesce(sum(greatest(t.amount - coalesce(paid.total_paid, 0), 0)) filter (where t.type in ('purchase', 'operating_expense')), 0)::numeric(12,2)
    into v_receivables, v_payables
  from public.transactions t
  left join (
    select tp.transaction_id, sum(tp.amount)::numeric(12,2) as total_paid
    from public.transaction_payments tp
    where tp.workspace_id = p_workspace_id
    group by tp.transaction_id
  ) paid on paid.transaction_id = t.id
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.type in ('sale', 'purchase', 'operating_expense');

  -- Operating expenses category breakdown
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'category_id', sub.category_id,
        'category_name', sub.category_name,
        'amount', sub.total_amount
      )
      order by sub.total_amount desc, sub.category_name asc
    ),
    '[]'::jsonb
  )
    into v_opex_categories
  from (
    select
      t.category_id,
      c.name as category_name,
      sum(t.amount)::numeric(12,2) as total_amount
    from public.transactions t
    join public.categories c on c.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and t.type = 'operating_expense'
      and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to
    group by t.category_id, c.name
  ) sub;

  -- COGS & data completeness
  select
    not exists (
      select 1
      from public.transactions t
      where t.workspace_id = p_workspace_id
        and t.status = 'confirmed'
        and t.type = 'sale'
        and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to
        and (
          not exists (
            select 1
            from public.sale_items si
            where si.workspace_id = t.workspace_id
              and si.transaction_id = t.id
          )
          or exists (
            select 1
            from public.sale_items si
            where si.workspace_id = t.workspace_id
              and si.transaction_id = t.id
              and si.unit_cost is null
          )
        )
    )
    into v_data_complete;

  if v_data_complete then
    select coalesce(sum(si.quantity * si.unit_cost), 0)::numeric(12,2)
      into v_cogs
    from public.sale_items si
    join public.transactions t
      on t.workspace_id = si.workspace_id
      and t.id = si.transaction_id
    where si.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and t.type = 'sale'
      and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to;

    v_gross_profit := (v_revenue - v_cogs)::numeric(12,2);
    v_operating_profit := (v_gross_profit - v_operating_expenses)::numeric(12,2);
  else
    v_cogs := null;
    v_gross_profit := null;
    v_operating_profit := null;
  end if;

  -- Low stock products
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', p.id,
        'name', p.name,
        'unit', p.unit,
        'current_qty', p.current_qty,
        'reorder_level', p.reorder_level
      )
      order by (p.current_qty - p.reorder_level) asc, p.name asc
    ),
    '[]'::jsonb
  )
    into v_low_stock
  from public.products p
  where p.workspace_id = p_workspace_id
    and p.is_active = true
    and p.current_qty <= p.reorder_level;

  return private.rpc_ok(
    jsonb_build_object(
      'period', jsonb_build_object('from', p_from, 'to', p_to),
      'revenue', v_revenue,
      'cash_received', v_cash_received,
      'digital_received', v_digital_received,
      'receivables', v_receivables,
      'payables', v_payables,
      'purchases', v_purchases,
      'operating_expenses', jsonb_build_object(
        'total', v_operating_expenses,
        'category_breakdown', v_opex_categories
      ),
      'cogs', v_cogs,
      'gross_profit', v_gross_profit,
      'operating_profit', v_operating_profit,
      'data_complete', v_data_complete,
      'low_stock', v_low_stock
    )
  );
exception
  when others then
    raise log 'get_business_summary failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to generate business summary.');
end;
$$;

revoke all on function public.get_business_summary(uuid, date, date) from public, anon;
grant execute on function public.get_business_summary(uuid, date, date) to authenticated, service_role;
