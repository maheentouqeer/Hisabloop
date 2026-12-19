-- Allow editing the personal/shared visibility of an existing Home transaction.
-- Keep the original five-argument RPC for backwards compatibility.
create or replace function public.update_transaction(
  p_id uuid,
  p_amount numeric,
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_description text,
  p_visibility text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_tx public.transactions%rowtype;
  v_account public.accounts%rowtype;
begin
  if p_visibility is null or p_visibility not in ('private', 'workspace') then
    return private.rpc_error('VALIDATION_ERROR', 'Visibility must be private or workspace.');
  end if;

  -- Reuse the existing update RPC so its membership, ownership, category,
  -- amount and transaction-status checks remain authoritative.
  v_result := public.update_transaction(
    p_id, p_amount, p_category_id, p_occurred_at, p_description
  );
  if coalesce((v_result ->> 'ok')::boolean, false) is not true then
    return v_result;
  end if;

  select t.*
    into v_tx
  from public.transactions t
  where t.id = p_id
  for update;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Transaction not found.');
  end if;

  select a.*
    into v_account
  from public.accounts a
  where a.id = v_tx.account_id
    and a.workspace_id = v_tx.workspace_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Transaction account not found.');
  end if;

  -- Shared accounts are always workspace-visible. Personal accounts can
  -- explicitly be private or shared, but only their owner can change them.
  if v_account.account_type = 'personal' then
    if v_account.owner_user_id <> auth.uid() then
      return private.rpc_error('FORBIDDEN', 'Only the personal account owner can change visibility.');
    end if;
  elsif p_visibility = 'private' then
    return private.rpc_error('VALIDATION_ERROR', 'A shared account transaction cannot be private.');
  end if;

  update public.transactions
  set visibility = p_visibility
  where id = p_id
  returning * into v_tx;

  return private.rpc_ok(jsonb_build_object('transaction', to_jsonb(v_tx)));
exception
  when others then
    raise log 'update_transaction visibility overload failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to update transaction visibility.');
end;
$$;

revoke all on function public.update_transaction(uuid, numeric, uuid, timestamptz, text, text) from public, anon;
grant execute on function public.update_transaction(uuid, numeric, uuid, timestamptz, text, text) to authenticated, service_role;
