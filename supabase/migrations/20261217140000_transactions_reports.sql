-- Task 3: Transactions, AI Confirm, Home Reports, and Receipt Storage
-- Do not edit older migrations.

-- ============================================================================
-- Private Helpers: Structured Error Raising & Parsing + Shared Transaction Insert
-- ============================================================================

create or replace function private.raise_rpc_error(p_code text, p_message text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  raise exception '%|%', p_code, p_message using errcode = 'P0001';
end;
$$;

revoke all on function private.raise_rpc_error(text, text) from public, anon, authenticated;

create or replace function private.parse_rpc_exception(p_sqlstate text, p_sqlerrm text, p_fn_name text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_code text;
  v_msg text;
begin
  if p_sqlstate = 'P0001' then
    v_code := split_part(p_sqlerrm, '|', 1);
    if v_code in ('UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'VALIDATION_ERROR', 'DUPLICATE_REQUEST') then
      v_msg := substr(p_sqlerrm, length(v_code) + 2);
      return private.rpc_error(v_code, v_msg);
    end if;
  end if;

  raise log '% failed: % %', p_fn_name, p_sqlstate, p_sqlerrm;
  return private.rpc_error('INTERNAL_ERROR', 'An unexpected error occurred.');
end;
$$;

revoke all on function private.parse_rpc_exception(text, text, text) from public, anon, authenticated;

create or replace function private.insert_transaction(
  p_workspace_id uuid,
  p_type text,
  p_amount numeric,
  p_account_id uuid,
  p_to_account_id uuid,
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_description text,
  p_visibility text,
  p_client_request_id text,
  p_source text default 'manual',
  p_receipt_id uuid default null,
  p_ai_draft_id uuid default null,
  out tx public.transactions,
  out is_duplicate boolean
)
returns record
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_member_role text;
  v_workspace_type text;
  v_currency_code text;
  v_client_request_id text;
  v_account public.accounts%rowtype;
  v_to_account public.accounts%rowtype;
  v_cat_workspace_id uuid;
  v_cat_mode text;
  v_cat_tx_type text;
  v_cat_active boolean;
  v_visibility text;
  v_occurred_at timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    perform private.raise_rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Workspace ID is required.');
  end if;

  select wm.role
    into v_member_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_user_id
    and wm.status = 'active';

  if not found then
    perform private.raise_rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if v_member_role = 'viewer' then
    perform private.raise_rpc_error('FORBIDDEN', 'Viewers cannot create transactions.');
  end if;

  select w.type, w.currency_code
    into v_workspace_type, v_currency_code
  from public.workspaces w
  where w.id = p_workspace_id;

  if not found then
    perform private.raise_rpc_error('NOT_FOUND', 'Workspace not found.');
  end if;

  if p_type is null or p_type not in ('income', 'expense', 'transfer') then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Transaction type must be income, expense, or transfer.');
  end if;

  if v_workspace_type = 'business' and p_type in ('income', 'expense') then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Income and expense transactions are only allowed in home workspaces.');
  end if;

  if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Amount must be greater than zero.');
  end if;

  v_client_request_id := trim(coalesce(p_client_request_id, ''));
  if v_client_request_id = '' then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Client request ID is required.');
  end if;

  select *
    into tx
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.created_by = v_user_id
    and t.client_request_id = v_client_request_id;

  if found then
    is_duplicate := true;
    return;
  end if;

  if p_account_id is null then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Account ID is required.');
  end if;

  select *
    into v_account
  from public.accounts a
  where a.id = p_account_id
    and a.workspace_id = p_workspace_id;

  if not found then
    perform private.raise_rpc_error('NOT_FOUND', 'Account not found in this workspace.');
  end if;

  if not v_account.is_active then
    perform private.raise_rpc_error('VALIDATION_ERROR', 'Account is inactive.');
  end if;

  if v_account.account_type = 'personal' and v_account.owner_user_id <> v_user_id then
    perform private.raise_rpc_error('FORBIDDEN', 'You can only use your own personal account.');
  end if;

  if p_type = 'transfer' then
    if p_to_account_id is null or p_to_account_id = p_account_id then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Transfer requires two different accounts.');
    end if;

    if p_category_id is not null then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Transfers cannot have a category.');
    end if;

    select *
      into v_to_account
    from public.accounts a
    where a.id = p_to_account_id
      and a.workspace_id = p_workspace_id;

    if not found then
      perform private.raise_rpc_error('NOT_FOUND', 'Destination account not found in this workspace.');
    end if;

    if not v_to_account.is_active then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Destination account is inactive.');
    end if;

    if v_to_account.account_type = 'personal' and v_to_account.owner_user_id <> v_user_id then
      perform private.raise_rpc_error('FORBIDDEN', 'Destination personal account must belong to you.');
    end if;

    if v_account.is_shared and v_member_role not in ('owner', 'admin') then
      perform private.raise_rpc_error('FORBIDDEN', 'Only workspace owner or admin can transfer from a shared account.');
    end if;

    if v_account.is_shared or v_to_account.is_shared then
      v_visibility := 'workspace';
    else
      v_visibility := coalesce(nullif(trim(p_visibility), ''), 'private');
      if v_visibility not in ('private', 'workspace') then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Invalid visibility.');
      end if;
    end if;
  else
    if p_to_account_id is not null then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Destination account is only allowed for transfers.');
    end if;

    if p_category_id is null then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Category is required.');
    end if;

    select c.workspace_id, c.mode, c.transaction_type, c.is_active
      into v_cat_workspace_id, v_cat_mode, v_cat_tx_type, v_cat_active
    from public.categories c
    where c.id = p_category_id;

    if not found then
      perform private.raise_rpc_error('NOT_FOUND', 'Category not found.');
    end if;

    if not v_cat_active then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Category is inactive.');
    end if;

    if v_cat_workspace_id is not null and v_cat_workspace_id <> p_workspace_id then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Category does not belong to this workspace.');
    end if;

    if v_cat_mode <> v_workspace_type or v_cat_tx_type <> p_type then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Category does not match workspace or transaction type.');
    end if;

    if v_account.is_shared then
      v_visibility := 'workspace';
    else
      v_visibility := coalesce(nullif(trim(p_visibility), ''), 'private');
      if v_visibility not in ('private', 'workspace') then
        perform private.raise_rpc_error('VALIDATION_ERROR', 'Invalid visibility.');
      end if;
    end if;
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  begin
    insert into public.transactions (
      workspace_id,
      account_id,
      to_account_id,
      created_by,
      type,
      amount,
      currency_code,
      category_id,
      occurred_at,
      description,
      visibility,
      status,
      source,
      client_request_id,
      receipt_id,
      ai_draft_id
    )
    values (
      p_workspace_id,
      p_account_id,
      p_to_account_id,
      v_user_id,
      p_type,
      round(p_amount, 2),
      v_currency_code,
      p_category_id,
      v_occurred_at,
      nullif(trim(coalesce(p_description, '')), ''),
      v_visibility,
      'confirmed',
      coalesce(nullif(trim(p_source), ''), 'manual'),
      v_client_request_id,
      p_receipt_id,
      p_ai_draft_id
    )
    returning * into tx;

    is_duplicate := false;
    return;
  exception when unique_violation then
    select *
      into tx
    from public.transactions t
    where t.workspace_id = p_workspace_id
      and t.created_by = v_user_id
      and t.client_request_id = v_client_request_id;

    if found then
      is_duplicate := true;
      return;
    end if;

    raise;
  end;
end;
$$;

revoke all on function private.insert_transaction(uuid, text, numeric, uuid, uuid, uuid, timestamptz, text, text, text, text, uuid, uuid) from public, anon, authenticated;

-- ============================================================================
-- RPC 1: create_transaction
-- ============================================================================

create or replace function public.create_transaction(
  p_workspace_id uuid,
  p_type text,
  p_amount numeric,
  p_account_id uuid,
  p_to_account_id uuid,
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_description text,
  p_visibility text,
  p_client_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
begin
  select *
    into v_res
  from private.insert_transaction(
    p_workspace_id,
    p_type,
    p_amount,
    p_account_id,
    p_to_account_id,
    p_category_id,
    p_occurred_at,
    p_description,
    p_visibility,
    p_client_request_id,
    'manual',
    null,
    null
  ) as r;

  return private.rpc_ok(
    jsonb_build_object(
      'transaction', to_jsonb(v_res.tx),
      'duplicate', v_res.is_duplicate
    )
  );
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Amount is out of range.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'create_transaction');
end;
$$;

revoke all on function public.create_transaction(uuid, text, numeric, uuid, uuid, uuid, timestamptz, text, text, text) from public, anon;
grant execute on function public.create_transaction(uuid, text, numeric, uuid, uuid, uuid, timestamptz, text, text, text) to authenticated, service_role;

-- ============================================================================
-- RPC 2: update_transaction
-- ============================================================================

create or replace function public.update_transaction(
  p_id uuid,
  p_amount numeric,
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
  v_workspace_type text;
  v_new_amount numeric(12,2);
  v_new_category_id uuid;
  v_cat_workspace_id uuid;
  v_cat_mode text;
  v_cat_tx_type text;
  v_cat_active boolean;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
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

  if not private.is_member(v_tx.workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if v_tx.status <> 'confirmed' then
    return private.rpc_error('VALIDATION_ERROR', 'Only confirmed transactions can be updated.');
  end if;

  if v_tx.type not in ('income', 'expense', 'transfer') then
    return private.rpc_error('VALIDATION_ERROR', 'Only income, expense, and transfer transactions can be updated.');
  end if;

  if v_tx.visibility = 'private' or exists (
    select 1
    from public.accounts a
    where a.workspace_id = v_tx.workspace_id
      and a.id in (v_tx.account_id, v_tx.to_account_id)
      and a.account_type = 'personal'
  ) then
    if v_tx.created_by <> v_user_id then
      return private.rpc_error('FORBIDDEN', 'Only the creator can update this transaction.');
    end if;
  else
    if v_tx.created_by <> v_user_id and not private.has_role(v_tx.workspace_id, array['owner', 'admin']) then
      return private.rpc_error('FORBIDDEN', 'Only the creator, owner, or admin can update this transaction.');
    end if;
  end if;

  if p_amount is not null then
    if p_amount = 'NaN'::numeric or p_amount <= 0 then
      return private.rpc_error('VALIDATION_ERROR', 'Amount must be greater than zero.');
    end if;
    v_new_amount := round(p_amount, 2);
  else
    v_new_amount := v_tx.amount;
  end if;

  if v_tx.type = 'transfer' then
    if p_category_id is not null then
      return private.rpc_error('VALIDATION_ERROR', 'Transfers cannot have a category.');
    end if;
    v_new_category_id := null;
  else
    v_new_category_id := coalesce(p_category_id, v_tx.category_id);

    select w.type
      into v_workspace_type
    from public.workspaces w
    where w.id = v_tx.workspace_id;

    select c.workspace_id, c.mode, c.transaction_type, c.is_active
      into v_cat_workspace_id, v_cat_mode, v_cat_tx_type, v_cat_active
    from public.categories c
    where c.id = v_new_category_id;

    if not found then
      return private.rpc_error('NOT_FOUND', 'Category not found.');
    end if;

    if not v_cat_active then
      return private.rpc_error('VALIDATION_ERROR', 'Category is inactive.');
    end if;

    if v_cat_workspace_id is not null and v_cat_workspace_id <> v_tx.workspace_id then
      return private.rpc_error('VALIDATION_ERROR', 'Category does not belong to this workspace.');
    end if;

    if v_cat_mode <> v_workspace_type or v_cat_tx_type <> v_tx.type then
      return private.rpc_error('VALIDATION_ERROR', 'Category does not match workspace or transaction type.');
    end if;
  end if;

  update public.transactions
  set amount = v_new_amount,
      category_id = v_new_category_id,
      occurred_at = coalesce(p_occurred_at, v_tx.occurred_at),
      description = coalesce(nullif(trim(p_description), ''), v_tx.description)
  where id = v_tx.id
  returning * into v_tx;

  return private.rpc_ok(jsonb_build_object('transaction', to_jsonb(v_tx)));
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Amount is out of range.');
  when others then
    raise log 'update_transaction failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to update transaction.');
end;
$$;

revoke all on function public.update_transaction(uuid, numeric, uuid, timestamptz, text) from public, anon;
grant execute on function public.update_transaction(uuid, numeric, uuid, timestamptz, text) to authenticated, service_role;

-- ============================================================================
-- RPC 3: void_transaction
-- ============================================================================

create or replace function public.void_transaction(
  p_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_tx public.transactions%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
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

  if not private.is_member(v_tx.workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if v_tx.type not in ('income', 'expense', 'transfer', 'operating_expense') then
    return private.rpc_error('VALIDATION_ERROR', 'This transaction type cannot be voided with this operation.');
  end if;

  if v_tx.status = 'voided' then
    return private.rpc_error('VALIDATION_ERROR', 'Transaction is already voided.');
  end if;

  if v_tx.visibility = 'private' or exists (
    select 1
    from public.accounts a
    where a.workspace_id = v_tx.workspace_id
      and a.id in (v_tx.account_id, v_tx.to_account_id)
      and a.account_type = 'personal'
  ) then
    if v_tx.created_by <> v_user_id then
      return private.rpc_error('FORBIDDEN', 'Only the creator can void this transaction.');
    end if;
  else
    if v_tx.created_by <> v_user_id and not private.has_role(v_tx.workspace_id, array['owner', 'admin']) then
      return private.rpc_error('FORBIDDEN', 'Only the creator, owner, or admin can void this transaction.');
    end if;
  end if;

  update public.transactions
  set status = 'voided',
      voided_by = v_user_id,
      voided_at = now(),
      void_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = v_tx.id
  returning * into v_tx;

  return private.rpc_ok(jsonb_build_object('transaction', to_jsonb(v_tx)));
exception
  when others then
    raise log 'void_transaction failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to void transaction.');
end;
$$;

revoke all on function public.void_transaction(uuid, text) from public, anon;
grant execute on function public.void_transaction(uuid, text) to authenticated, service_role;

-- ============================================================================
-- RPC 4: confirm_ai_draft
-- ============================================================================

create or replace function public.confirm_ai_draft(
  p_draft_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_draft public.ai_drafts%rowtype;
  v_source text;
  v_idx int;
  v_count int;
  v_item jsonb;
  v_res record;
  v_txs jsonb := '[]'::jsonb;
  v_existing_txs jsonb;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_draft_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Draft ID is required.');
  end if;

  select *
    into v_draft
  from public.ai_drafts d
  where d.id = p_draft_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'AI draft not found.');
  end if;

  if v_draft.created_by <> v_user_id then
    return private.rpc_error('FORBIDDEN', 'Only the draft creator can confirm it.');
  end if;

  if not private.is_member(v_draft.workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if v_draft.status = 'confirmed' then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.client_request_id), '[]'::jsonb)
      into v_existing_txs
    from public.transactions t
    where t.workspace_id = v_draft.workspace_id
      and t.ai_draft_id = v_draft.id;

    return private.rpc_ok(
      jsonb_build_object(
        'draft', to_jsonb(v_draft),
        'transactions', v_existing_txs,
        'duplicate', true
      )
    );
  end if;

  if v_draft.status <> 'pending' then
    return private.rpc_error('VALIDATION_ERROR', 'Draft is not pending.');
  end if;

  if v_draft.expires_at <= now() then
    return private.rpc_error('VALIDATION_ERROR', 'Draft has expired.');
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return private.rpc_error('VALIDATION_ERROR', 'At least one transaction item is required.');
  end if;

  v_source := case when v_draft.input_type = 'receipt' then 'receipt' else 'ai' end;
  v_count := jsonb_array_length(p_items);

  for v_idx in 0..(v_count - 1) loop
    v_item := p_items -> v_idx;
    if jsonb_typeof(v_item) <> 'object' then
      perform private.raise_rpc_error('VALIDATION_ERROR', 'Each item must be a JSON object.');
    end if;

    select *
      into v_res
    from private.insert_transaction(
      v_draft.workspace_id,
      v_item ->> 'type',
      nullif(trim(coalesce(v_item ->> 'amount', '')), '')::numeric,
      nullif(trim(coalesce(v_item ->> 'account_id', '')), '')::uuid,
      nullif(trim(coalesce(v_item ->> 'to_account_id', '')), '')::uuid,
      nullif(trim(coalesce(v_item ->> 'category_id', '')), '')::uuid,
      coalesce(nullif(trim(coalesce(v_item ->> 'occurred_at', '')), '')::timestamptz, now()),
      v_item ->> 'description',
      v_item ->> 'visibility',
      v_draft.id::text || ':' || v_idx::text,
      v_source,
      null,
      v_draft.id
    ) as r;

    v_txs := v_txs || jsonb_build_array(to_jsonb(v_res.tx));
  end loop;

  update public.ai_drafts
  set status = 'confirmed'
  where id = v_draft.id
  returning * into v_draft;

  return private.rpc_ok(
    jsonb_build_object(
      'draft', to_jsonb(v_draft),
      'transactions', v_txs,
      'duplicate', false
    )
  );
exception
  when invalid_text_representation or numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Invalid field value in draft items.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'confirm_ai_draft');
end;
$$;

revoke all on function public.confirm_ai_draft(uuid, jsonb) from public, anon;
grant execute on function public.confirm_ai_draft(uuid, jsonb) to authenticated, service_role;

-- ============================================================================
-- RPC 5: get_account_balances
-- ============================================================================

create or replace function public.get_account_balances(
  p_workspace_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_accounts jsonb;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace ID is required.');
  end if;

  if not private.is_member(p_workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  with visible_accounts as (
    select a.*
    from public.accounts a
    where a.workspace_id = p_workspace_id
      and (
        (a.is_shared = true and a.account_type <> 'personal')
        or (a.account_type = 'personal' and a.owner_user_id = v_user_id)
      )
  ),
  tx_deltas as (
    select
      va.id as account_id,
      coalesce(sum(
        case
          when t.type = 'income' and t.account_id = va.id then t.amount
          when t.type = 'expense' and t.account_id = va.id then -t.amount
          when t.type = 'transfer' and t.to_account_id = va.id then t.amount
          when t.type = 'transfer' and t.account_id = va.id then -t.amount
          else 0
        end
      ), 0)::numeric(12,2) as tx_net
    from visible_accounts va
    left join public.transactions t
      on t.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and (t.account_id = va.id or t.to_account_id = va.id)
    group by va.id
  ),
  payment_deltas as (
    select
      va.id as account_id,
      coalesce(sum(
        case
          when t.type = 'sale' then tp.amount
          when t.type in ('purchase', 'operating_expense') then -tp.amount
          else 0
        end
      ), 0)::numeric(12,2) as payment_net
    from visible_accounts va
    left join public.transaction_payments tp
      on tp.workspace_id = p_workspace_id
      and tp.account_id = va.id
    left join public.transactions t
      on t.workspace_id = tp.workspace_id
      and t.id = tp.transaction_id
      and t.status = 'confirmed'
    group by va.id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'account_id', va.id,
        'name', va.name,
        'account_type', va.account_type,
        'is_shared', va.is_shared,
        'is_active', va.is_active,
        'currency_code', va.currency_code,
        'opening_balance', va.opening_balance,
        'balance', (va.opening_balance + td.tx_net + pd.payment_net)::numeric(12,2)
      )
      order by va.is_shared desc, va.name asc
    ),
    '[]'::jsonb
  )
    into v_accounts
  from visible_accounts va
  join tx_deltas td on td.account_id = va.id
  join payment_deltas pd on pd.account_id = va.id;

  return private.rpc_ok(jsonb_build_object('accounts', v_accounts));
exception
  when others then
    raise log 'get_account_balances failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to compute account balances.');
end;
$$;

revoke all on function public.get_account_balances(uuid) from public, anon;
grant execute on function public.get_account_balances(uuid) to authenticated, service_role;

-- ============================================================================
-- RPC 6: get_home_summary
-- ============================================================================

create or replace function public.get_home_summary(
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
  v_shared_income numeric(12,2);
  v_shared_expenses numeric(12,2);
  v_shared_categories jsonb;
  v_shared_contributions jsonb;
  v_my_income numeric(12,2);
  v_my_expenses numeric(12,2);
  v_my_contributions numeric(12,2);
  v_my_categories jsonb;
  v_budgets jsonb;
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

  if v_workspace_type <> 'home' then
    return private.rpc_error('VALIDATION_ERROR', 'Home summary is only available for home workspaces.');
  end if;

  -- Shared income & expenses (shared accounts only, workspace visibility, excluding voided)
  select
    coalesce(sum(t.amount) filter (where t.type = 'income'), 0)::numeric(12,2),
    coalesce(sum(t.amount) filter (where t.type = 'expense'), 0)::numeric(12,2)
    into v_shared_income, v_shared_expenses
  from public.transactions t
  join public.accounts a
    on a.workspace_id = t.workspace_id
    and a.id = t.account_id
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.visibility = 'workspace'
    and a.is_shared = true
    and t.type in ('income', 'expense')
    and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to;

  -- Shared category breakdown (expenses)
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
    into v_shared_categories
  from (
    select
      t.category_id,
      c.name as category_name,
      sum(t.amount)::numeric(12,2) as total_amount
    from public.transactions t
    join public.accounts a
      on a.workspace_id = t.workspace_id
      and a.id = t.account_id
    join public.categories c on c.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and t.visibility = 'workspace'
      and a.is_shared = true
      and t.type = 'expense'
      and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to
    group by t.category_id, c.name
  ) sub;

  -- Shared contributions per member (workspace-visible transfers from personal -> shared)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', sub.user_id,
        'display_name', sub.display_name,
        'amount', sub.total_amount
      )
      order by sub.total_amount desc, sub.display_name asc
    ),
    '[]'::jsonb
  )
    into v_shared_contributions
  from (
    select
      t.created_by as user_id,
      p.display_name,
      sum(t.amount)::numeric(12,2) as total_amount
    from public.transactions t
    join public.accounts fa
      on fa.workspace_id = t.workspace_id
      and fa.id = t.account_id
    join public.accounts ta
      on ta.workspace_id = t.workspace_id
      and ta.id = t.to_account_id
    join public.profiles p on p.id = t.created_by
    where t.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and t.visibility = 'workspace'
      and t.type = 'transfer'
      and fa.account_type = 'personal'
      and ta.is_shared = true
      and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to
    group by t.created_by, p.display_name
  ) sub;

  -- Mine: caller's personal accounts only
  select
    coalesce(sum(t.amount) filter (where t.type = 'income'), 0)::numeric(12,2),
    coalesce(sum(t.amount) filter (where t.type = 'expense'), 0)::numeric(12,2)
    into v_my_income, v_my_expenses
  from public.transactions t
  join public.accounts a
    on a.workspace_id = t.workspace_id
    and a.id = t.account_id
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and a.account_type = 'personal'
    and a.owner_user_id = v_user_id
    and t.type in ('income', 'expense')
    and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to;

  -- My contributions (transfers from caller's personal account to shared account)
  select coalesce(sum(t.amount), 0)::numeric(12,2)
    into v_my_contributions
  from public.transactions t
  join public.accounts fa
    on fa.workspace_id = t.workspace_id
    and fa.id = t.account_id
  join public.accounts ta
    on ta.workspace_id = t.workspace_id
    and ta.id = t.to_account_id
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.visibility = 'workspace'
    and t.type = 'transfer'
    and fa.account_type = 'personal'
    and fa.owner_user_id = v_user_id
    and ta.is_shared = true
    and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to;

  -- My category breakdown (personal account expenses)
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
    into v_my_categories
  from (
    select
      t.category_id,
      c.name as category_name,
      sum(t.amount)::numeric(12,2) as total_amount
    from public.transactions t
    join public.accounts a
      on a.workspace_id = t.workspace_id
      and a.id = t.account_id
    join public.categories c on c.id = t.category_id
    where t.workspace_id = p_workspace_id
      and t.status = 'confirmed'
      and a.account_type = 'personal'
      and a.owner_user_id = v_user_id
      and t.type = 'expense'
      and (t.occurred_at at time zone 'Asia/Karachi')::date between p_from and p_to
    group by t.category_id, c.name
  ) sub;

  -- Budgets (shared expenses only)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'budget_id', sub.id,
        'category_id', sub.category_id,
        'category_name', sub.category_name,
        'account_id', sub.account_id,
        'period_start', sub.period_start,
        'period_end', sub.period_end,
        'amount', sub.budget_amount,
        'spent', sub.spent_amount,
        'remaining', (sub.budget_amount - sub.spent_amount)::numeric(12,2),
        'percent', case
          when sub.budget_amount > 0 then round((sub.spent_amount / sub.budget_amount) * 100, 2)
          else 0
        end
      )
      order by sub.period_start asc, sub.category_name asc
    ),
    '[]'::jsonb
  )
    into v_budgets
  from (
    select
      b.id,
      b.category_id,
      c.name as category_name,
      b.account_id,
      b.period_start,
      b.period_end,
      b.amount as budget_amount,
      coalesce(sum(t.amount), 0)::numeric(12,2) as spent_amount
    from public.budgets b
    join public.categories c on c.id = b.category_id
    left join public.transactions t
      on t.workspace_id = b.workspace_id
      and t.status = 'confirmed'
      and t.visibility = 'workspace'
      and t.type = 'expense'
      and t.category_id = b.category_id
      and (b.account_id is null or t.account_id = b.account_id)
      and (t.occurred_at at time zone 'Asia/Karachi')::date between b.period_start and b.period_end
      and exists (
        select 1
        from public.accounts a
        where a.workspace_id = t.workspace_id
          and a.id = t.account_id
          and a.is_shared = true
      )
    where b.workspace_id = p_workspace_id
      and b.period_start <= p_to
      and b.period_end >= p_from
    group by b.id, b.category_id, c.name, b.account_id, b.period_start, b.period_end, b.amount
  ) sub;

  return private.rpc_ok(
    jsonb_build_object(
      'period', jsonb_build_object('from', p_from, 'to', p_to),
      'shared', jsonb_build_object(
        'income', v_shared_income,
        'expenses', v_shared_expenses,
        'category_breakdown', v_shared_categories,
        'contributions', v_shared_contributions
      ),
      'mine', jsonb_build_object(
        'income', v_my_income,
        'expenses', v_my_expenses,
        'contributions', v_my_contributions,
        'category_breakdown', v_my_categories
      ),
      'budgets', v_budgets
    )
  );
exception
  when others then
    raise log 'get_home_summary failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to generate home summary.');
end;
$$;

revoke all on function public.get_home_summary(uuid, date, date) from public, anon;
grant execute on function public.get_home_summary(uuid, date, date) to authenticated, service_role;

-- ============================================================================
-- Storage: Private "receipts" bucket & RLS policies
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy receipts_storage_insert_own_folder
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'receipts'
    and array_length(storage.foldername(name), 1) >= 2
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  );

create policy receipts_storage_select_own_folder
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'receipts'
    and array_length(storage.foldername(name), 1) >= 2
    and (storage.foldername(name))[2] = auth.uid()::text
    and exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id::text = (storage.foldername(name))[1]
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    )
  );
