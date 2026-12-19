-- Task 2: Domain Schema
-- Tables: receipts, ai_drafts, transactions, transaction_payments, products,
-- sale_items, purchase_items, stock_movements, budgets, grocery_lists, grocery_items, shopping_trips.
-- Includes composite foreign keys, validation triggers, indexes, RLS, and explicit grants.

-- ============================================================================
-- Composite unique key on existing accounts table
-- ============================================================================

alter table public.accounts
  add constraint uq_accounts_workspace_id_id unique (workspace_id, id);

-- ============================================================================
-- Tables
-- ============================================================================

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  uploaded_by uuid not null references public.profiles(id),
  storage_path text not null check (char_length(trim(storage_path)) > 0),
  file_hash text,
  extracted_payload jsonb,
  processing_status text not null default 'pending' check (processing_status in ('pending', 'processing', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index idx_receipts_workspace_id on public.receipts (workspace_id);
create index idx_receipts_uploaded_by on public.receipts (uploaded_by);

create trigger trg_receipts_updated_at
before update on public.receipts
for each row execute function private.set_updated_at();

create table public.ai_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  input_type text not null check (input_type in ('text', 'voice', 'receipt')),
  raw_text text,
  parsed_payload jsonb,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index idx_ai_drafts_workspace_id on public.ai_drafts (workspace_id);
create index idx_ai_drafts_created_by on public.ai_drafts (created_by);

create trigger trg_ai_drafts_updated_at
before update on public.ai_drafts
for each row execute function private.set_updated_at();

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid,
  to_account_id uuid,
  created_by uuid not null references public.profiles(id),
  type text not null check (type in ('income', 'expense', 'transfer', 'sale', 'purchase', 'operating_expense')),
  amount numeric(12,2) not null check (amount <> 'NaN'::numeric and amount > 0),
  currency_code text not null default 'PKR' check (char_length(trim(currency_code)) = 3),
  category_id uuid references public.categories(id),
  occurred_at timestamptz not null default now(),
  description text,
  party_name text,
  payment_status text check (payment_status in ('paid', 'partial', 'unpaid')),
  visibility text not null default 'workspace' check (visibility in ('private', 'workspace')),
  status text not null default 'confirmed' check (status in ('confirmed', 'voided')),
  voided_by uuid references public.profiles(id),
  voided_at timestamptz,
  void_reason text,
  source text not null default 'manual' check (source in ('manual', 'ai', 'receipt', 'shopping')),
  client_request_id text not null check (char_length(trim(client_request_id)) > 0),
  receipt_id uuid,
  ai_draft_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, created_by, client_request_id),
  foreign key (workspace_id, account_id) references public.accounts(workspace_id, id),
  foreign key (workspace_id, to_account_id) references public.accounts(workspace_id, id),
  foreign key (workspace_id, receipt_id) references public.receipts(workspace_id, id),
  foreign key (workspace_id, ai_draft_id) references public.ai_drafts(workspace_id, id),
  constraint chk_transactions_transfer_accounts check (
    (type = 'transfer' and account_id is not null and to_account_id is not null and account_id <> to_account_id)
    or (type <> 'transfer' and to_account_id is null)
  ),
  constraint chk_transactions_account_required check (
    (type in ('income', 'expense', 'transfer') and account_id is not null)
    or (type in ('sale', 'purchase', 'operating_expense'))
  ),
  constraint chk_transactions_payment_status check (
    (type in ('sale', 'purchase', 'operating_expense') and payment_status is not null)
    or (type in ('income', 'expense', 'transfer') and payment_status is null)
  ),
  constraint chk_transactions_void_fields check (
    (status = 'confirmed' and voided_by is null and voided_at is null and void_reason is null)
    or (status = 'voided' and voided_by is not null and voided_at is not null)
  )
);

create index idx_transactions_workspace_occurred_at on public.transactions (workspace_id, occurred_at desc);
create index idx_transactions_workspace_account on public.transactions (workspace_id, account_id) where account_id is not null;
create index idx_transactions_workspace_to_account on public.transactions (workspace_id, to_account_id) where to_account_id is not null;
create index idx_transactions_category_id on public.transactions (category_id) where category_id is not null;
create index idx_transactions_created_by on public.transactions (created_by);
create index idx_transactions_voided_by on public.transactions (voided_by) where voided_by is not null;
create index idx_transactions_receipt_id on public.transactions (workspace_id, receipt_id) where receipt_id is not null;
create index idx_transactions_ai_draft_id on public.transactions (workspace_id, ai_draft_id) where ai_draft_id is not null;

create trigger trg_transactions_updated_at
before update on public.transactions
for each row execute function private.set_updated_at();

create table public.transaction_payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  account_id uuid not null,
  method text not null check (method in ('cash', 'card', 'bank', 'other')),
  amount numeric(12,2) not null check (amount <> 'NaN'::numeric and amount > 0),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, account_id) references public.accounts(workspace_id, id)
);

create index idx_transaction_payments_tx on public.transaction_payments (workspace_id, transaction_id);
create index idx_transaction_payments_account on public.transaction_payments (workspace_id, account_id);

create trigger trg_transaction_payments_updated_at
before update on public.transaction_payments
for each row execute function private.set_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  unit text not null default 'pcs' check (char_length(trim(unit)) > 0),
  current_qty numeric(12,2) not null default 0 check (current_qty <> 'NaN'::numeric and current_qty >= 0),
  reorder_level numeric(12,2) not null default 0 check (reorder_level <> 'NaN'::numeric and reorder_level >= 0),
  avg_unit_cost numeric(12,2) not null default 0 check (avg_unit_cost <> 'NaN'::numeric and avg_unit_cost >= 0),
  selling_price numeric(12,2) not null default 0 check (selling_price <> 'NaN'::numeric and selling_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index idx_products_workspace_id on public.products (workspace_id);

create trigger trg_products_updated_at
before update on public.products
for each row execute function private.set_updated_at();

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  product_id uuid,
  name text not null check (char_length(trim(name)) > 0),
  quantity numeric(12,2) not null check (quantity <> 'NaN'::numeric and quantity > 0),
  unit text not null default 'pcs' check (char_length(trim(unit)) > 0),
  unit_price numeric(12,2) not null check (unit_price <> 'NaN'::numeric and unit_price >= 0),
  unit_cost numeric(12,2) check (unit_cost is null or (unit_cost <> 'NaN'::numeric and unit_cost >= 0)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references public.products(workspace_id, id)
);

create index idx_sale_items_tx on public.sale_items (workspace_id, transaction_id);
create index idx_sale_items_product on public.sale_items (workspace_id, product_id) where product_id is not null;

create trigger trg_sale_items_updated_at
before update on public.sale_items
for each row execute function private.set_updated_at();

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  transaction_id uuid not null,
  product_id uuid,
  name text not null check (char_length(trim(name)) > 0),
  quantity numeric(12,2) not null check (quantity <> 'NaN'::numeric and quantity > 0),
  unit text not null default 'pcs' check (char_length(trim(unit)) > 0),
  unit_price numeric(12,2) not null check (unit_price <> 'NaN'::numeric and unit_price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references public.products(workspace_id, id)
);

create index idx_purchase_items_tx on public.purchase_items (workspace_id, transaction_id);
create index idx_purchase_items_product on public.purchase_items (workspace_id, product_id) where product_id is not null;

create trigger trg_purchase_items_updated_at
before update on public.purchase_items
for each row execute function private.set_updated_at();

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid not null,
  movement_type text not null check (movement_type in ('purchase', 'sale', 'adjustment', 'return')),
  quantity numeric(12,2) not null check (quantity <> 'NaN'::numeric and quantity <> 0),
  unit_cost numeric(12,2) check (unit_cost is null or (unit_cost <> 'NaN'::numeric and unit_cost >= 0)),
  transaction_id uuid,
  occurred_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, product_id) references public.products(workspace_id, id),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id)
);

create index idx_stock_movements_workspace_occurred_at on public.stock_movements (workspace_id, occurred_at desc);
create index idx_stock_movements_product on public.stock_movements (workspace_id, product_id);
create index idx_stock_movements_tx on public.stock_movements (workspace_id, transaction_id) where transaction_id is not null;
create index idx_stock_movements_created_by on public.stock_movements (created_by);

create trigger trg_stock_movements_updated_at
before update on public.stock_movements
for each row execute function private.set_updated_at();

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_id uuid,
  category_id uuid not null references public.categories(id),
  period_start date not null,
  period_end date not null,
  amount numeric(12,2) not null check (amount <> 'NaN'::numeric and amount > 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, account_id) references public.accounts(workspace_id, id),
  unique (workspace_id, category_id, period_start),
  constraint chk_budgets_period check (period_end >= period_start)
);

create index idx_budgets_workspace_id on public.budgets (workspace_id);
create index idx_budgets_account on public.budgets (workspace_id, account_id) where account_id is not null;
create index idx_budgets_category_id on public.budgets (category_id);
create index idx_budgets_created_by on public.budgets (created_by);

create trigger trg_budgets_updated_at
before update on public.budgets
for each row execute function private.set_updated_at();

create table public.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  status text not null default 'active' check (status in ('active', 'shopping', 'completed', 'archived')),
  created_by uuid not null references public.profiles(id),
  assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index idx_grocery_lists_workspace_id on public.grocery_lists (workspace_id);
create index idx_grocery_lists_created_by on public.grocery_lists (created_by);
create index idx_grocery_lists_assigned_to on public.grocery_lists (assigned_to) where assigned_to is not null;

create trigger trg_grocery_lists_updated_at
before update on public.grocery_lists
for each row execute function private.set_updated_at();

create table public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id uuid not null,
  name text not null check (char_length(trim(name)) > 0),
  quantity numeric(12,2) not null default 1 check (quantity <> 'NaN'::numeric and quantity > 0),
  unit text,
  brand text,
  note text,
  status text not null default 'needed' check (status in ('needed', 'purchased', 'unavailable', 'substituted')),
  substitute_name text,
  estimated_price numeric(12,2) check (estimated_price is null or (estimated_price <> 'NaN'::numeric and estimated_price >= 0)),
  actual_price numeric(12,2) check (actual_price is null or (actual_price <> 'NaN'::numeric and actual_price >= 0)),
  added_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, list_id) references public.grocery_lists(workspace_id, id) on delete cascade
);

create index idx_grocery_items_list on public.grocery_items (workspace_id, list_id);
create index idx_grocery_items_added_by on public.grocery_items (added_by);
create index idx_grocery_items_updated_by on public.grocery_items (updated_by);

create trigger trg_grocery_items_updated_at
before update on public.grocery_items
for each row execute function private.set_updated_at();

create table public.shopping_trips (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  list_id uuid not null,
  shopper_id uuid not null references public.profiles(id),
  estimated_total numeric(12,2) check (estimated_total is null or (estimated_total <> 'NaN'::numeric and estimated_total >= 0)),
  actual_total numeric(12,2) check (actual_total is null or (actual_total <> 'NaN'::numeric and actual_total >= 0)),
  payment_account_id uuid,
  receipt_id uuid,
  transaction_id uuid,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, list_id) references public.grocery_lists(workspace_id, id) on delete cascade,
  foreign key (workspace_id, payment_account_id) references public.accounts(workspace_id, id),
  foreign key (workspace_id, receipt_id) references public.receipts(workspace_id, id),
  foreign key (workspace_id, transaction_id) references public.transactions(workspace_id, id)
);

create index idx_shopping_trips_list on public.shopping_trips (workspace_id, list_id);
create index idx_shopping_trips_shopper_id on public.shopping_trips (shopper_id);
create index idx_shopping_trips_payment_account on public.shopping_trips (workspace_id, payment_account_id) where payment_account_id is not null;
create index idx_shopping_trips_receipt on public.shopping_trips (workspace_id, receipt_id) where receipt_id is not null;
create index idx_shopping_trips_tx on public.shopping_trips (workspace_id, transaction_id) where transaction_id is not null;

create trigger trg_shopping_trips_updated_at
before update on public.shopping_trips
for each row execute function private.set_updated_at();

-- ============================================================================
-- Validation & Audit Triggers
-- ============================================================================

create or replace function private.validate_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_type text;
  v_cat_mode text;
  v_cat_tx_type text;
  v_cat_workspace_id uuid;
  v_account_type text;
  v_account_owner uuid;
  v_to_account_type text;
  v_to_account_owner uuid;
begin
  select w.type
    into v_workspace_type
  from public.workspaces w
  where w.id = new.workspace_id;

  if not found then
    raise exception 'Workspace not found';
  end if;

  if v_workspace_type = 'home' and new.type not in ('income', 'expense', 'transfer') then
    raise exception 'Invalid transaction type % for home workspace', new.type;
  end if;

  if v_workspace_type = 'business' and new.type not in ('sale', 'purchase', 'operating_expense', 'transfer') then
    raise exception 'Invalid transaction type % for business workspace', new.type;
  end if;

  if new.type = 'transfer' then
    if new.account_id is null or new.to_account_id is null or new.account_id = new.to_account_id then
      raise exception 'Transfer requires two different accounts';
    end if;
    if new.category_id is not null then
      raise exception 'Transfer cannot have a category';
    end if;
  end if;

  if new.category_id is not null then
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

    if v_cat_mode <> v_workspace_type or v_cat_tx_type <> new.type then
      raise exception 'Category does not match workspace type or transaction type';
    end if;
  end if;

  if new.account_id is not null then
    select a.account_type, a.owner_user_id
      into v_account_type, v_account_owner
    from public.accounts a
    where a.id = new.account_id
      and a.workspace_id = new.workspace_id;

    if not found then
      raise exception 'Account not found in workspace';
    end if;

    if v_account_type = 'personal' and v_account_owner <> new.created_by then
      raise exception 'Personal account can only be used by its owner';
    end if;
  end if;

  if new.visibility = 'private' then
    if new.account_id is null or v_account_type <> 'personal' or v_account_owner <> new.created_by then
      raise exception 'Private visibility is only allowed for the creator''s personal account';
    end if;

    if new.to_account_id is not null then
      select a.account_type, a.owner_user_id
        into v_to_account_type, v_to_account_owner
      from public.accounts a
      where a.id = new.to_account_id
        and a.workspace_id = new.workspace_id;

      if not found or v_to_account_type <> 'personal' or v_to_account_owner <> new.created_by then
        raise exception 'Private transfer destination must be the creator''s personal account';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.validate_transaction() from public, anon, authenticated;

create trigger trg_transactions_validate
before insert or update on public.transactions
for each row execute function private.validate_transaction();

create or replace function private.validate_budget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_type text;
  v_cat_workspace_id uuid;
  v_cat_mode text;
  v_cat_tx_type text;
  v_account_shared boolean;
  v_account_type text;
begin
  select w.type
    into v_workspace_type
  from public.workspaces w
  where w.id = new.workspace_id;

  if not found or v_workspace_type <> 'home' then
    raise exception 'Budgets are only allowed in home workspaces';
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
    raise exception 'Budget category must be a home expense category';
  end if;

  if new.account_id is not null then
    select a.is_shared, a.account_type
      into v_account_shared, v_account_type
    from public.accounts a
    where a.id = new.account_id
      and a.workspace_id = new.workspace_id;

    if not found or v_account_shared <> true or v_account_type = 'personal' then
      raise exception 'Budget account must be null or a shared account';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.validate_budget() from public, anon, authenticated;

create trigger trg_budgets_validate
before insert or update on public.budgets
for each row execute function private.validate_budget();

create or replace function private.set_grocery_item_updated_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.updated_by = auth.uid();
  elsif tg_op = 'INSERT' and new.updated_by is null then
    new.updated_by = new.added_by;
  end if;
  return new;
end;
$$;

revoke all on function private.set_grocery_item_updated_by() from public, anon, authenticated;

create trigger trg_grocery_items_set_updated_by
before insert or update on public.grocery_items
for each row execute function private.set_grocery_item_updated_by();

-- ============================================================================
-- RLS & Explicit Grants
-- ============================================================================

alter table public.receipts enable row level security;
alter table public.ai_drafts enable row level security;
alter table public.transactions enable row level security;
alter table public.transaction_payments enable row level security;
alter table public.products enable row level security;
alter table public.sale_items enable row level security;
alter table public.purchase_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.budgets enable row level security;
alter table public.grocery_lists enable row level security;
alter table public.grocery_items enable row level security;
alter table public.shopping_trips enable row level security;

revoke all on table public.receipts from public, anon, authenticated;
revoke all on table public.ai_drafts from public, anon, authenticated;
revoke all on table public.transactions from public, anon, authenticated;
revoke all on table public.transaction_payments from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.sale_items from public, anon, authenticated;
revoke all on table public.purchase_items from public, anon, authenticated;
revoke all on table public.stock_movements from public, anon, authenticated;
revoke all on table public.budgets from public, anon, authenticated;
revoke all on table public.grocery_lists from public, anon, authenticated;
revoke all on table public.grocery_items from public, anon, authenticated;
revoke all on table public.shopping_trips from public, anon, authenticated;

grant all on table public.receipts to service_role;
grant all on table public.ai_drafts to service_role;
grant all on table public.transactions to service_role;
grant all on table public.transaction_payments to service_role;
grant all on table public.products to service_role;
grant all on table public.sale_items to service_role;
grant all on table public.purchase_items to service_role;
grant all on table public.stock_movements to service_role;
grant all on table public.budgets to service_role;
grant all on table public.grocery_lists to service_role;
grant all on table public.grocery_items to service_role;
grant all on table public.shopping_trips to service_role;

grant select on table public.transactions to authenticated;
grant select on table public.transaction_payments to authenticated;
grant select on table public.sale_items to authenticated;
grant select on table public.purchase_items to authenticated;
grant select on table public.stock_movements to authenticated;
grant select on table public.shopping_trips to authenticated;

grant select, insert (workspace_id, name, unit, reorder_level, selling_price, is_active), update (name, unit, reorder_level, selling_price, is_active) on table public.products to authenticated;
grant select, insert, update (category_id, account_id, period_start, period_end, amount), delete on table public.budgets to authenticated;
grant select, insert, update (name, status, assigned_to) on table public.grocery_lists to authenticated;
grant select, insert, update (list_id, name, quantity, unit, brand, note, status, substitute_name, estimated_price, actual_price) on table public.grocery_items to authenticated;
grant select, insert on table public.receipts to authenticated;
grant select, insert, update (status) on table public.ai_drafts to authenticated;

-- transactions policies
create policy transactions_select_visible
  on public.transactions
  for select
  to authenticated
  using (
    private.is_member(workspace_id)
    and (visibility = 'workspace' or created_by = auth.uid())
  );

-- transaction_payments policies
create policy transaction_payments_select_parent_visible
  on public.transaction_payments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.transactions t
      where t.workspace_id = transaction_payments.workspace_id
        and t.id = transaction_payments.transaction_id
        and private.is_member(t.workspace_id)
        and (t.visibility = 'workspace' or t.created_by = auth.uid())
    )
  );

-- sale_items policies
create policy sale_items_select_parent_visible
  on public.sale_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.transactions t
      where t.workspace_id = sale_items.workspace_id
        and t.id = sale_items.transaction_id
        and private.is_member(t.workspace_id)
        and (t.visibility = 'workspace' or t.created_by = auth.uid())
    )
  );

-- purchase_items policies
create policy purchase_items_select_parent_visible
  on public.purchase_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.transactions t
      where t.workspace_id = purchase_items.workspace_id
        and t.id = purchase_items.transaction_id
        and private.is_member(t.workspace_id)
        and (t.visibility = 'workspace' or t.created_by = auth.uid())
    )
  );

-- stock_movements policies
create policy stock_movements_select_member
  on public.stock_movements
  for select
  to authenticated
  using (private.is_member(workspace_id));

-- shopping_trips policies
create policy shopping_trips_select_member
  on public.shopping_trips
  for select
  to authenticated
  using (private.is_member(workspace_id));

-- products policies
create policy products_select_member
  on public.products
  for select
  to authenticated
  using (private.is_member(workspace_id));

create policy products_insert_member
  on public.products
  for insert
  to authenticated
  with check (private.has_role(workspace_id, array['owner', 'admin', 'member']));

create policy products_update_member
  on public.products
  for update
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin', 'member']))
  with check (private.has_role(workspace_id, array['owner', 'admin', 'member']));

-- budgets policies
create policy budgets_select_member
  on public.budgets
  for select
  to authenticated
  using (private.is_member(workspace_id));

create policy budgets_insert_admin
  on public.budgets
  for insert
  to authenticated
  with check (
    private.has_role(workspace_id, array['owner', 'admin'])
    and created_by = auth.uid()
  );

create policy budgets_update_admin
  on public.budgets
  for update
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin']))
  with check (private.has_role(workspace_id, array['owner', 'admin']));

create policy budgets_delete_admin
  on public.budgets
  for delete
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin']));

-- grocery_lists policies
create policy grocery_lists_select_member
  on public.grocery_lists
  for select
  to authenticated
  using (private.is_member(workspace_id));

create policy grocery_lists_insert_member
  on public.grocery_lists
  for insert
  to authenticated
  with check (
    private.has_role(workspace_id, array['owner', 'admin', 'member'])
    and created_by = auth.uid()
    and (
      assigned_to is null
      or exists (
        select 1
        from public.workspace_members wm
        where wm.workspace_id = grocery_lists.workspace_id
          and wm.user_id = grocery_lists.assigned_to
          and wm.status = 'active'
      )
    )
  );

create policy grocery_lists_update_member
  on public.grocery_lists
  for update
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin', 'member']))
  with check (
    private.has_role(workspace_id, array['owner', 'admin', 'member'])
    and (
      assigned_to is null
      or exists (
        select 1
        from public.workspace_members wm
        where wm.workspace_id = grocery_lists.workspace_id
          and wm.user_id = grocery_lists.assigned_to
          and wm.status = 'active'
      )
    )
  );

-- grocery_items policies
create policy grocery_items_select_member
  on public.grocery_items
  for select
  to authenticated
  using (private.is_member(workspace_id));

create policy grocery_items_insert_member
  on public.grocery_items
  for insert
  to authenticated
  with check (
    private.has_role(workspace_id, array['owner', 'admin', 'member'])
    and added_by = auth.uid()
  );

create policy grocery_items_update_member
  on public.grocery_items
  for update
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin', 'member']))
  with check (private.has_role(workspace_id, array['owner', 'admin', 'member']));

-- receipts policies
create policy receipts_select_creator
  on public.receipts
  for select
  to authenticated
  using (
    private.is_member(workspace_id)
    and uploaded_by = auth.uid()
  );

create policy receipts_insert_creator
  on public.receipts
  for insert
  to authenticated
  with check (
    private.is_member(workspace_id)
    and uploaded_by = auth.uid()
    and starts_with(storage_path, workspace_id::text || '/')
  );

-- ai_drafts policies
create policy ai_drafts_select_creator
  on public.ai_drafts
  for select
  to authenticated
  using (
    private.is_member(workspace_id)
    and created_by = auth.uid()
  );

create policy ai_drafts_insert_creator_pending
  on public.ai_drafts
  for insert
  to authenticated
  with check (
    private.is_member(workspace_id)
    and created_by = auth.uid()
    and status = 'pending'
  );

create policy ai_drafts_update_creator_cancel_only
  on public.ai_drafts
  for update
  to authenticated
  using (
    private.is_member(workspace_id)
    and created_by = auth.uid()
    and status = 'pending'
  )
  with check (
    private.is_member(workspace_id)
    and created_by = auth.uid()
    and status = 'cancelled'
  );
