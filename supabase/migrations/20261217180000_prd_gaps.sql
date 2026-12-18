-- Task 6: Remaining PRD Items
-- 1. cash_closings + get_cash_closing + save_cash_closing
-- 2. recurring_items
-- 3. set_member_role + remove_member (with join code rotation)
-- 4. transaction_audit + after-update trigger
-- 5. find_duplicate_receipt
-- 6. supabase_realtime for grocery_lists & grocery_items
-- 7. get_home_summary updated with "net" in shared and mine

-- ============================================================================
-- 1. Cash Closings (Business)
-- ============================================================================

create table public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid not null,
  closing_date date not null,
  opening_cash numeric(12,2) not null check (opening_cash <> 'NaN'::numeric),
  cash_in numeric(12,2) not null check (cash_in <> 'NaN'::numeric and cash_in >= 0),
  cash_out numeric(12,2) not null check (cash_out <> 'NaN'::numeric and cash_out >= 0),
  expected_cash numeric(12,2) not null check (expected_cash <> 'NaN'::numeric),
  counted_cash numeric(12,2) not null check (counted_cash <> 'NaN'::numeric and counted_cash >= 0),
  difference numeric(12,2) not null check (difference <> 'NaN'::numeric),
  note text,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, account_id, closing_date),
  foreign key (workspace_id, account_id) references public.accounts(workspace_id, id)
);

create index idx_cash_closings_workspace_date on public.cash_closings (workspace_id, closing_date desc);
create index idx_cash_closings_account on public.cash_closings (workspace_id, account_id);

create trigger trg_cash_closings_updated_at
before update on public.cash_closings
for each row execute function private.set_updated_at();

alter table public.cash_closings enable row level security;

revoke all on table public.cash_closings from public, anon, authenticated;
grant all on table public.cash_closings to service_role;
grant select on table public.cash_closings to authenticated;

create policy cash_closings_select_member
  on public.cash_closings
  for select
  to authenticated
  using (private.is_member(workspace_id));

create or replace function private.compute_cash_closing_figures(
  p_workspace_id uuid,
  p_account_id uuid,
  p_date date,
  out opening_cash numeric(12,2),
  out cash_in numeric(12,2),
  out cash_out numeric(12,2),
  out expected_cash numeric(12,2)
)
returns record
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_account_opening numeric(12,2);
  v_prior_payments numeric(12,2);
  v_prior_transfers numeric(12,2);
  v_day_payments_in numeric(12,2);
  v_day_payments_out numeric(12,2);
  v_day_transfers_in numeric(12,2);
  v_day_transfers_out numeric(12,2);
begin
  select a.opening_balance
    into v_account_opening
  from public.accounts a
  where a.workspace_id = p_workspace_id
    and a.id = p_account_id;

  -- Prior payments (< p_date in Asia/Karachi)
  select coalesce(sum(
    case
      when t.type = 'sale' then tp.amount
      when t.type in ('purchase', 'operating_expense') then -tp.amount
      else 0
    end
  ), 0)::numeric(12,2)
    into v_prior_payments
  from public.transaction_payments tp
  join public.transactions t
    on t.workspace_id = tp.workspace_id
    and t.id = tp.transaction_id
  where tp.workspace_id = p_workspace_id
    and tp.account_id = p_account_id
    and t.status = 'confirmed'
    and (tp.paid_at at time zone 'Asia/Karachi')::date < p_date;

  -- Prior transfers (< p_date in Asia/Karachi)
  select coalesce(sum(
    case
      when t.to_account_id = p_account_id then t.amount
      when t.account_id = p_account_id then -t.amount
      else 0
    end
  ), 0)::numeric(12,2)
    into v_prior_transfers
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.type = 'transfer'
    and (t.account_id = p_account_id or t.to_account_id = p_account_id)
    and (t.occurred_at at time zone 'Asia/Karachi')::date < p_date;

  opening_cash := (v_account_opening + v_prior_payments + v_prior_transfers)::numeric(12,2);

  -- Day payments (= p_date in Asia/Karachi)
  select
    coalesce(sum(tp.amount) filter (where t.type = 'sale'), 0)::numeric(12,2),
    coalesce(sum(tp.amount) filter (where t.type in ('purchase', 'operating_expense')), 0)::numeric(12,2)
    into v_day_payments_in, v_day_payments_out
  from public.transaction_payments tp
  join public.transactions t
    on t.workspace_id = tp.workspace_id
    and t.id = tp.transaction_id
  where tp.workspace_id = p_workspace_id
    and tp.account_id = p_account_id
    and t.status = 'confirmed'
    and (tp.paid_at at time zone 'Asia/Karachi')::date = p_date;

  -- Day transfers (= p_date in Asia/Karachi)
  select
    coalesce(sum(t.amount) filter (where t.to_account_id = p_account_id), 0)::numeric(12,2),
    coalesce(sum(t.amount) filter (where t.account_id = p_account_id), 0)::numeric(12,2)
    into v_day_transfers_in, v_day_transfers_out
  from public.transactions t
  where t.workspace_id = p_workspace_id
    and t.status = 'confirmed'
    and t.type = 'transfer'
    and (t.account_id = p_account_id or t.to_account_id = p_account_id)
    and (t.occurred_at at time zone 'Asia/Karachi')::date = p_date;

  cash_in := (v_day_payments_in + v_day_transfers_in)::numeric(12,2);
  cash_out := (v_day_payments_out + v_day_transfers_out)::numeric(12,2);
  expected_cash := (opening_cash + cash_in - cash_out)::numeric(12,2);
end;
$$;

revoke all on function private.compute_cash_closing_figures(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.get_cash_closing(
  p_account_id uuid,
  p_date date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_acc public.accounts%rowtype;
  v_ws_type text;
  v_fig record;
  v_saved public.cash_closings%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_account_id is null or p_date is null then
    return private.rpc_error('VALIDATION_ERROR', 'Account ID and date are required.');
  end if;

  select *
    into v_acc
  from public.accounts a
  where a.id = p_account_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Account not found.');
  end if;

  if not private.is_member(v_acc.workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  select w.type
    into v_ws_type
  from public.workspaces w
  where w.id = v_acc.workspace_id;

  if v_ws_type <> 'business' then
    return private.rpc_error('VALIDATION_ERROR', 'Cash closing is only available for business workspaces.');
  end if;

  if not v_acc.is_shared or v_acc.account_type <> 'cash' then
    return private.rpc_error('VALIDATION_ERROR', 'Cash closing requires a shared cash account.');
  end if;

  select * into v_fig
  from private.compute_cash_closing_figures(v_acc.workspace_id, p_account_id, p_date) as r;

  select *
    into v_saved
  from public.cash_closings cc
  where cc.workspace_id = v_acc.workspace_id
    and cc.account_id = p_account_id
    and cc.closing_date = p_date;

  return private.rpc_ok(
    jsonb_build_object(
      'account_id', p_account_id,
      'closing_date', p_date,
      'opening_cash', v_fig.opening_cash,
      'cash_in', v_fig.cash_in,
      'cash_out', v_fig.cash_out,
      'expected_cash', v_fig.expected_cash,
      'saved_closing', case when found then to_jsonb(v_saved) else null end
    )
  );
exception
  when others then
    raise log 'get_cash_closing failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to compute cash closing.');
end;
$$;

revoke all on function public.get_cash_closing(uuid, date) from public, anon;
grant execute on function public.get_cash_closing(uuid, date) to authenticated, service_role;

create or replace function public.save_cash_closing(
  p_account_id uuid,
  p_date date,
  p_counted_cash numeric,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acc public.accounts%rowtype;
  v_actor record;
  v_counted numeric(12,2);
  v_fig record;
  v_closing public.cash_closings%rowtype;
begin
  if auth.uid() is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_account_id is null or p_date is null then
    return private.rpc_error('VALIDATION_ERROR', 'Account ID and date are required.');
  end if;

  if p_counted_cash is null or p_counted_cash = 'NaN'::numeric or p_counted_cash < 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Counted cash must be zero or greater.');
  end if;
  v_counted := round(p_counted_cash, 2);

  select *
    into v_acc
  from public.accounts a
  where a.id = p_account_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Account not found.');
  end if;

  select * into v_actor from private.require_business_actor(v_acc.workspace_id) as r;

  if not v_acc.is_shared or v_acc.account_type <> 'cash' then
    return private.rpc_error('VALIDATION_ERROR', 'Cash closing requires a shared cash account.');
  end if;

  select * into v_fig
  from private.compute_cash_closing_figures(v_acc.workspace_id, p_account_id, p_date) as r;

  insert into public.cash_closings (
    workspace_id,
    account_id,
    closing_date,
    opening_cash,
    cash_in,
    cash_out,
    expected_cash,
    counted_cash,
    difference,
    note,
    created_by
  )
  values (
    v_acc.workspace_id,
    p_account_id,
    p_date,
    v_fig.opening_cash,
    v_fig.cash_in,
    v_fig.cash_out,
    v_fig.expected_cash,
    v_counted,
    (v_counted - v_fig.expected_cash)::numeric(12,2),
    nullif(trim(coalesce(p_note, '')), ''),
    v_actor.user_id
  )
  on conflict (workspace_id, account_id, closing_date) do update
  set opening_cash = excluded.opening_cash,
      cash_in = excluded.cash_in,
      cash_out = excluded.cash_out,
      expected_cash = excluded.expected_cash,
      counted_cash = excluded.counted_cash,
      difference = excluded.difference,
      note = excluded.note,
      created_by = excluded.created_by
  returning * into v_closing;

  return private.rpc_ok(jsonb_build_object('cash_closing', to_jsonb(v_closing)));
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Counted cash is out of range.');
  when others then
    return private.parse_rpc_exception(sqlstate, sqlerrm, 'save_cash_closing');
end;
$$;

revoke all on function public.save_cash_closing(uuid, date, numeric, text) from public, anon;
grant execute on function public.save_cash_closing(uuid, date, numeric, text) to authenticated, service_role;

-- ============================================================================
-- 2. Recurring Items (Home)
-- ============================================================================

create table public.recurring_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  amount numeric(12,2) not null check (amount <> 'NaN'::numeric and amount > 0),
  category_id uuid not null references public.categories(id),
  frequency text not null check (frequency in ('weekly', 'monthly')),
  next_due_date date not null,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_recurring_items_workspace on public.recurring_items (workspace_id);
create index idx_recurring_items_due_date on public.recurring_items (workspace_id, next_due_date) where is_active = true;

create trigger trg_recurring_items_updated_at
before update on public.recurring_items
for each row execute function private.set_updated_at();

create or replace function private.validate_recurring_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws_type text;
  v_cat_workspace_id uuid;
  v_cat_mode text;
  v_cat_tx_type text;
begin
  select w.type
    into v_ws_type
  from public.workspaces w
  where w.id = new.workspace_id;

  if not found or v_ws_type <> 'home' then
    raise exception 'Recurring items are only allowed in home workspaces';
  end if;

  select c.workspace_id, c.mode, c.transaction_type
    into v_cat_workspace_id, v_cat_mode, v_cat_tx_type
  from public.categories c
  where c.id = new.category_id;

  if not found then
    raise exception 'Category not found';
  end if;

  if v_cat_workspace_id is not null and v_cat_workspace_id <> new.workspace_id then
    raise exception 'Category does not belong to this workspace';
  end if;

  if v_cat_mode <> 'home' or v_cat_tx_type <> 'expense' then
    raise exception 'Recurring item category must be a home expense category';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_recurring_item() from public, anon, authenticated;

create trigger trg_recurring_items_validate
before insert or update on public.recurring_items
for each row execute function private.validate_recurring_item();

alter table public.recurring_items enable row level security;

revoke all on table public.recurring_items from public, anon, authenticated;
grant all on table public.recurring_items to service_role;
grant select,
  insert (workspace_id, title, amount, category_id, frequency, next_due_date, is_active, created_by),
  update (title, amount, category_id, frequency, next_due_date, is_active)
  on table public.recurring_items to authenticated;

create policy recurring_items_select_member
  on public.recurring_items
  for select
  to authenticated
  using (private.is_member(workspace_id));

create policy recurring_items_insert_member
  on public.recurring_items
  for insert
  to authenticated
  with check (
    private.has_role(workspace_id, array['owner', 'admin', 'member'])
    and created_by = auth.uid()
  );

create policy recurring_items_update_member
  on public.recurring_items
  for update
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin', 'member']))
  with check (private.has_role(workspace_id, array['owner', 'admin', 'member']));

-- ============================================================================
-- 3. Member Management: set_member_role & remove_member
-- ============================================================================

create or replace function public.set_member_role(
  p_workspace_id uuid,
  p_user_id uuid,
  p_role text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_role text;
  v_target public.workspace_members%rowtype;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null or p_user_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace ID and user ID are required.');
  end if;

  if p_role is null or p_role not in ('admin', 'member', 'viewer') then
    return private.rpc_error('VALIDATION_ERROR', 'Role must be admin, member, or viewer.');
  end if;

  select wm.role
    into v_caller_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_caller_id
    and wm.status = 'active';

  if not found or v_caller_role not in ('owner', 'admin') then
    return private.rpc_error('FORBIDDEN', 'Only workspace owner or admin can change member roles.');
  end if;

  select *
    into v_target
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = p_user_id
  for update;

  if not found or v_target.status <> 'active' then
    return private.rpc_error('NOT_FOUND', 'Active workspace member not found.');
  end if;

  if v_target.role = 'owner' then
    return private.rpc_error('FORBIDDEN', 'The workspace owner role cannot be changed.');
  end if;

  if v_caller_role = 'admin' then
    if p_role = 'admin' or v_target.role = 'admin' then
      return private.rpc_error('FORBIDDEN', 'Admins can only manage member and viewer roles.');
    end if;
  end if;

  update public.workspace_members
  set role = p_role
  where id = v_target.id
  returning * into v_target;

  return private.rpc_ok(jsonb_build_object('membership', to_jsonb(v_target)));
exception
  when others then
    raise log 'set_member_role failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to update member role.');
end;
$$;

revoke all on function public.set_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated, service_role;

create or replace function public.remove_member(
  p_workspace_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_caller_role text;
  v_target public.workspace_members%rowtype;
  v_new_code text;
  v_attempts int := 0;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_workspace_id is null or p_user_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace ID and user ID are required.');
  end if;

  select wm.role
    into v_caller_role
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = v_caller_id
    and wm.status = 'active';

  if not found or v_caller_role not in ('owner', 'admin') then
    return private.rpc_error('FORBIDDEN', 'Only workspace owner or admin can remove members.');
  end if;

  select *
    into v_target
  from public.workspace_members wm
  where wm.workspace_id = p_workspace_id
    and wm.user_id = p_user_id
  for update;

  if not found or v_target.status <> 'active' then
    return private.rpc_error('NOT_FOUND', 'Active workspace member not found.');
  end if;

  if v_target.role = 'owner' then
    return private.rpc_error('FORBIDDEN', 'The workspace owner cannot be removed.');
  end if;

  if v_caller_role = 'admin' and v_target.role = 'admin' then
    return private.rpc_error('FORBIDDEN', 'Admins cannot remove another admin.');
  end if;

  update public.workspace_members
  set status = 'removed'
  where id = v_target.id
  returning * into v_target;

  -- Rotate join code
  loop
    v_attempts := v_attempts + 1;
    v_new_code := private.generate_join_code();
    begin
      update public.workspace_join_codes
      set code = v_new_code
      where workspace_id = p_workspace_id;
      exit;
    exception when unique_violation then
      if v_attempts >= 10 then
        raise exception 'Could not rotate join code';
      end if;
    end;
  end loop;

  return private.rpc_ok(
    jsonb_build_object(
      'membership', to_jsonb(v_target),
      'join_code', v_new_code
    )
  );
exception
  when others then
    raise log 'remove_member failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to remove member.');
end;
$$;

revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated, service_role;

-- ============================================================================
-- 4. Transaction Audit
-- ============================================================================

create table public.transaction_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  changed_by uuid references public.profiles(id),
  old_data jsonb not null,
  new_data jsonb not null,
  changed_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id) on delete cascade
);

create index idx_transaction_audit_tx on public.transaction_audit (workspace_id, transaction_id);
create index idx_transaction_audit_changed_at on public.transaction_audit (changed_at desc);

alter table public.transaction_audit enable row level security;

revoke all on table public.transaction_audit from public, anon, authenticated;
grant all on table public.transaction_audit to service_role;
grant select on table public.transaction_audit to authenticated;

create policy transaction_audit_select_parent_visible
  on public.transaction_audit
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.transactions t
      where t.workspace_id = transaction_audit.workspace_id
        and t.id = transaction_audit.transaction_id
        and private.is_member(t.workspace_id)
        and (t.visibility = 'workspace' or t.created_by = auth.uid())
    )
  );

create or replace function private.audit_transaction_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.transaction_audit (
    workspace_id,
    transaction_id,
    changed_by,
    old_data,
    new_data,
    changed_at
  )
  values (
    new.workspace_id,
    new.id,
    coalesce(auth.uid(), new.voided_by, new.created_by),
    to_jsonb(old),
    to_jsonb(new),
    now()
  );
  return new;
end;
$$;

revoke all on function private.audit_transaction_update() from public, anon, authenticated;

create trigger trg_transactions_audit_update
after update on public.transactions
for each row
when (old.created_at is distinct from now())
execute function private.audit_transaction_update();

-- ============================================================================
-- 5. Duplicate Receipt Check
-- ============================================================================

create or replace function public.find_duplicate_receipt(
  p_workspace_id uuid,
  p_file_hash text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_hash text;
  v_receipt public.receipts%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  v_hash := trim(coalesce(p_file_hash, ''));
  if p_workspace_id is null or v_hash = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace ID and file hash are required.');
  end if;

  if not private.is_member(p_workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  select *
    into v_receipt
  from public.receipts r
  where r.workspace_id = p_workspace_id
    and r.uploaded_by = v_user_id
    and r.file_hash = v_hash
  order by r.created_at desc
  limit 1;

  return private.rpc_ok(
    jsonb_build_object(
      'is_duplicate', found,
      'existing_receipt', case when found then to_jsonb(v_receipt) else null end
    )
  );
exception
  when others then
    raise log 'find_duplicate_receipt failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to check duplicate receipt.');
end;
$$;

revoke all on function public.find_duplicate_receipt(uuid, text) from public, anon;
grant execute on function public.find_duplicate_receipt(uuid, text) to authenticated, service_role;

-- ============================================================================
-- 6. Realtime Publication
-- ============================================================================

alter publication supabase_realtime add table public.grocery_lists;
alter publication supabase_realtime add table public.grocery_items;

-- ============================================================================
-- 7. get_home_summary with "net" added to shared and mine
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
        'net', (v_shared_income - v_shared_expenses)::numeric(12,2),
        'category_breakdown', v_shared_categories,
        'contributions', v_shared_contributions
      ),
      'mine', jsonb_build_object(
        'income', v_my_income,
        'expenses', v_my_expenses,
        'net', (v_my_income - v_my_expenses)::numeric(12,2),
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
