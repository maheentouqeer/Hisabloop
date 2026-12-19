-- Task 1: Core Schema (profiles, workspaces, workspace_members, workspace_join_codes, accounts, categories)
-- Includes private helper functions, RLS, explicit grants, RPCs, and system category seeds.

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ============================================================================
-- Helper functions (private schema)
-- ============================================================================

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;

create or replace function private.rpc_ok(p_data jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'data', coalesce(p_data, '{}'::jsonb),
    'error', null
  );
$$;

revoke all on function private.rpc_ok(jsonb) from public, anon, authenticated;

create or replace function private.rpc_error(p_code text, p_message text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'ok', false,
    'data', null,
    'error', jsonb_build_object(
      'code', p_code,
      'message', p_message
    )
  );
$$;

revoke all on function private.rpc_error(text, text) from public, anon, authenticated;

create or replace function private.generate_join_code()
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_i int;
begin
  for v_i in 1..8 loop
    v_code := v_code || substr(v_chars, floor(random() * length(v_chars) + 1)::int, 1);
  end loop;
  return v_code;
end;
$$;

revoke all on function private.generate_join_code() from public, anon, authenticated;

-- ============================================================================
-- Tables
-- ============================================================================

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0),
  preferred_language text not null default 'en' check (char_length(trim(preferred_language)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function private.set_updated_at();

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  type text not null check (type in ('home', 'business')),
  owner_id uuid not null references public.profiles(id),
  currency_code text not null default 'PKR' check (char_length(trim(currency_code)) = 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_workspaces_updated_at
before update on public.workspaces
for each row execute function private.set_updated_at();

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  status text not null default 'active' check (status in ('active', 'removed')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index idx_workspace_members_user_id on public.workspace_members (user_id);

create trigger trg_workspace_members_updated_at
before update on public.workspace_members
for each row execute function private.set_updated_at();

create table public.workspace_join_codes (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  code text not null unique check (char_length(code) = 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_workspace_join_codes_updated_at
before update on public.workspace_join_codes
for each row execute function private.set_updated_at();

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  account_type text not null check (account_type in ('personal', 'household', 'cash', 'bank', 'other')),
  owner_user_id uuid references public.profiles(id),
  is_shared boolean not null,
  opening_balance numeric(12,2) not null default 0 check (opening_balance <> 'NaN'::numeric and opening_balance >= 0),
  currency_code text not null default 'PKR' check (char_length(trim(currency_code)) = 3),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_accounts_personal_ownership check (
    (account_type = 'personal' and owner_user_id is not null and is_shared = false)
    or (account_type <> 'personal' and owner_user_id is null and is_shared = true)
  )
);

create index idx_accounts_workspace_id on public.accounts (workspace_id);
create index idx_accounts_owner_user_id on public.accounts (owner_user_id) where owner_user_id is not null;

create trigger trg_accounts_updated_at
before update on public.accounts
for each row execute function private.set_updated_at();

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  mode text not null check (mode in ('home', 'business')),
  transaction_type text not null check (transaction_type in ('income', 'expense', 'sale', 'purchase', 'operating_expense')),
  name text not null check (char_length(trim(name)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_categories_mode_type check (
    (mode = 'home' and transaction_type in ('income', 'expense'))
    or (mode = 'business' and transaction_type in ('sale', 'purchase', 'operating_expense'))
  )
);

create unique index idx_categories_system_unique
  on public.categories (mode, transaction_type, lower(name))
  where workspace_id is null;

create unique index idx_categories_workspace_unique
  on public.categories (workspace_id, mode, transaction_type, lower(name))
  where workspace_id is not null;

create trigger trg_categories_updated_at
before update on public.categories
for each row execute function private.set_updated_at();

-- ============================================================================
-- Auth user -> profile trigger
-- ============================================================================

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );

  insert into public.profiles (id, display_name, preferred_language)
  values (new.id, v_display_name, 'en')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

insert into public.profiles (id, display_name, preferred_language)
select
  u.id,
  coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'User'
  ),
  'en'
from auth.users u
on conflict (id) do nothing;

-- ============================================================================
-- Membership helper functions (SECURITY DEFINER in private schema)
-- ============================================================================

create or replace function private.is_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = p_workspace_id
        and wm.user_id = auth.uid()
        and wm.status = 'active'
    );
$$;

revoke all on function private.is_member(uuid) from public, anon;
grant execute on function private.is_member(uuid) to authenticated, service_role;

create or replace function private.has_role(p_workspace_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.workspace_members wm
      where wm.workspace_id = p_workspace_id
        and wm.user_id = auth.uid()
        and wm.status = 'active'
        and wm.role = any(p_roles)
    );
$$;

revoke all on function private.has_role(uuid, text[]) from public, anon;
grant execute on function private.has_role(uuid, text[]) to authenticated, service_role;

-- ============================================================================
-- RLS & Explicit Grants
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_join_codes enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.workspaces from public, anon, authenticated;
revoke all on table public.workspace_members from public, anon, authenticated;
revoke all on table public.workspace_join_codes from public, anon, authenticated;
revoke all on table public.accounts from public, anon, authenticated;
revoke all on table public.categories from public, anon, authenticated;

grant all on table public.profiles to service_role;
grant all on table public.workspaces to service_role;
grant all on table public.workspace_members to service_role;
grant all on table public.workspace_join_codes to service_role;
grant all on table public.accounts to service_role;
grant all on table public.categories to service_role;

grant select, update (display_name, preferred_language) on table public.profiles to authenticated;
grant select on table public.workspaces to authenticated;
grant select on table public.workspace_members to authenticated;
grant select on table public.workspace_join_codes to authenticated;
grant select on table public.accounts to authenticated;
grant select, insert, update (name, is_active) on table public.categories to authenticated;

-- profiles policies
create policy profiles_select_own_or_comember
  on public.profiles
  for select
  to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.workspace_members wm
      where wm.user_id = profiles.id
        and wm.status = 'active'
        and private.is_member(wm.workspace_id)
    )
  );

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- workspaces policies
create policy workspaces_select_member
  on public.workspaces
  for select
  to authenticated
  using (private.is_member(id));

-- workspace_members policies
create policy workspace_members_select_member
  on public.workspace_members
  for select
  to authenticated
  using (private.is_member(workspace_id));

-- workspace_join_codes policies
create policy workspace_join_codes_select_admin
  on public.workspace_join_codes
  for select
  to authenticated
  using (private.has_role(workspace_id, array['owner', 'admin']));

-- accounts policies
create policy accounts_select_member_and_visibility
  on public.accounts
  for select
  to authenticated
  using (
    private.is_member(workspace_id)
    and (
      (is_shared = true and account_type <> 'personal')
      or (account_type = 'personal' and owner_user_id = auth.uid())
    )
  );

-- categories policies
create policy categories_select_system_or_member
  on public.categories
  for select
  to authenticated
  using (
    auth.uid() is not null
    and (
      workspace_id is null
      or private.is_member(workspace_id)
    )
  );

create policy categories_insert_admin
  on public.categories
  for insert
  to authenticated
  with check (
    workspace_id is not null
    and private.has_role(workspace_id, array['owner', 'admin'])
    and exists (
      select 1
      from public.workspaces w
      where w.id = categories.workspace_id
        and w.type = categories.mode
    )
  );

create policy categories_update_admin
  on public.categories
  for update
  to authenticated
  using (
    workspace_id is not null
    and private.has_role(workspace_id, array['owner', 'admin'])
  )
  with check (
    workspace_id is not null
    and private.has_role(workspace_id, array['owner', 'admin'])
  );

-- ============================================================================
-- RPC Functions
-- ============================================================================

create or replace function public.create_workspace(
  p_name text,
  p_type text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_name text;
  v_workspace public.workspaces%rowtype;
  v_code text;
  v_attempts int := 0;
  v_accounts jsonb;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  v_name := trim(coalesce(p_name, ''));
  if v_name = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace name is required.');
  end if;

  if p_type is null or p_type not in ('home', 'business') then
    return private.rpc_error('VALIDATION_ERROR', 'Workspace type must be home or business.');
  end if;

  insert into public.workspaces (name, type, owner_id)
  values (v_name, p_type, v_user_id)
  returning * into v_workspace;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (v_workspace.id, v_user_id, 'owner', 'active');

  loop
    v_attempts := v_attempts + 1;
    v_code := private.generate_join_code();
    begin
      insert into public.workspace_join_codes (workspace_id, code)
      values (v_workspace.id, v_code);
      exit;
    exception when unique_violation then
      if v_attempts >= 10 then
        raise exception 'Could not generate unique join code';
      end if;
    end;
  end loop;

  if p_type = 'home' then
    with inserted as (
      insert into public.accounts (workspace_id, name, account_type, owner_user_id, is_shared, currency_code)
      values
        (v_workspace.id, 'Household', 'household', null, true, v_workspace.currency_code),
        (v_workspace.id, 'My Cash', 'personal', v_user_id, false, v_workspace.currency_code)
      returning *
    )
    select jsonb_agg(to_jsonb(inserted)) into v_accounts from inserted;
  else
    with inserted as (
      insert into public.accounts (workspace_id, name, account_type, owner_user_id, is_shared, currency_code)
      values
        (v_workspace.id, 'Cash', 'cash', null, true, v_workspace.currency_code),
        (v_workspace.id, 'Bank', 'bank', null, true, v_workspace.currency_code)
      returning *
    )
    select jsonb_agg(to_jsonb(inserted)) into v_accounts from inserted;
  end if;

  return private.rpc_ok(
    jsonb_build_object(
      'workspace', to_jsonb(v_workspace),
      'join_code', v_code,
      'accounts', coalesce(v_accounts, '[]'::jsonb)
    )
  );
exception
  when others then
    raise log 'create_workspace failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to create workspace.');
end;
$$;

revoke all on function public.create_workspace(text, text) from public, anon;
grant execute on function public.create_workspace(text, text) to authenticated, service_role;

create or replace function public.join_workspace(
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_code text;
  v_workspace public.workspaces%rowtype;
  v_member public.workspace_members%rowtype;
  v_personal_account public.accounts%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  v_code := upper(trim(coalesce(p_code, '')));
  if v_code = '' then
    return private.rpc_error('VALIDATION_ERROR', 'Join code is required.');
  end if;

  select w.*
    into v_workspace
  from public.workspace_join_codes jc
  join public.workspaces w on w.id = jc.workspace_id
  where jc.code = v_code;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Invalid join code.');
  end if;

  select *
    into v_member
  from public.workspace_members wm
  where wm.workspace_id = v_workspace.id
    and wm.user_id = v_user_id;

  if found then
    if v_member.status = 'active' then
      return private.rpc_error('DUPLICATE_REQUEST', 'You are already a member of this workspace.');
    end if;

    if v_member.status = 'removed' then
      return private.rpc_error('FORBIDDEN', 'You have been removed from this workspace.');
    end if;

    return private.rpc_error('FORBIDDEN', 'You cannot join this workspace.');
  else
    insert into public.workspace_members (workspace_id, user_id, role, status)
    values (v_workspace.id, v_user_id, 'member', 'active')
    returning * into v_member;
  end if;

  if v_workspace.type = 'home' then
    select *
      into v_personal_account
    from public.accounts a
    where a.workspace_id = v_workspace.id
      and a.account_type = 'personal'
      and a.owner_user_id = v_user_id
    limit 1;

    if not found then
      insert into public.accounts (workspace_id, name, account_type, owner_user_id, is_shared, currency_code)
      values (v_workspace.id, 'My Cash', 'personal', v_user_id, false, v_workspace.currency_code)
      returning * into v_personal_account;
    end if;
  end if;

  return private.rpc_ok(
    jsonb_build_object(
      'workspace', to_jsonb(v_workspace),
      'membership', to_jsonb(v_member)
    )
  );
exception
  when unique_violation then
    return private.rpc_error('DUPLICATE_REQUEST', 'You are already a member of this workspace.');
  when others then
    raise log 'join_workspace failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to join workspace.');
end;
$$;

revoke all on function public.join_workspace(text) from public, anon;
grant execute on function public.join_workspace(text) to authenticated, service_role;

create or replace function public.set_opening_balance(
  p_account_id uuid,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_account public.accounts%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    return private.rpc_error('UNAUTHENTICATED', 'Authentication required.');
  end if;

  if p_account_id is null then
    return private.rpc_error('VALIDATION_ERROR', 'Account ID is required.');
  end if;

  if p_amount is null or p_amount = 'NaN'::numeric or p_amount < 0 then
    return private.rpc_error('VALIDATION_ERROR', 'Opening balance must be zero or greater.');
  end if;

  select *
    into v_account
  from public.accounts a
  where a.id = p_account_id;

  if not found then
    return private.rpc_error('NOT_FOUND', 'Account not found.');
  end if;

  if not private.is_member(v_account.workspace_id) then
    return private.rpc_error('FORBIDDEN', 'You are not an active member of this workspace.');
  end if;

  if v_account.account_type = 'personal' then
    if v_account.owner_user_id <> v_user_id then
      return private.rpc_error('FORBIDDEN', 'Only the account owner can update this personal account.');
    end if;
  else
    if not private.has_role(v_account.workspace_id, array['owner', 'admin']) then
      return private.rpc_error('FORBIDDEN', 'Only workspace owner or admin can update shared accounts.');
    end if;
  end if;

  update public.accounts
  set opening_balance = round(p_amount, 2)
  where id = p_account_id
  returning * into v_account;

  return private.rpc_ok(
    jsonb_build_object('account', to_jsonb(v_account))
  );
exception
  when numeric_value_out_of_range then
    return private.rpc_error('VALIDATION_ERROR', 'Opening balance is out of range.');
  when others then
    raise log 'set_opening_balance failed: % %', sqlstate, sqlerrm;
    return private.rpc_error('INTERNAL_ERROR', 'Failed to set opening balance.');
end;
$$;

revoke all on function public.set_opening_balance(uuid, numeric) from public, anon;
grant execute on function public.set_opening_balance(uuid, numeric) to authenticated, service_role;

-- ============================================================================
-- Seed: System Categories
-- ============================================================================

insert into public.categories (workspace_id, mode, transaction_type, name, is_active)
values
  -- Home expense
  (null, 'home', 'expense', 'Groceries', true),
  (null, 'home', 'expense', 'Fuel', true),
  (null, 'home', 'expense', 'Utilities', true),
  (null, 'home', 'expense', 'Rent', true),
  (null, 'home', 'expense', 'Education', true),
  (null, 'home', 'expense', 'Health', true),
  (null, 'home', 'expense', 'Transport', true),
  (null, 'home', 'expense', 'Other', true),
  -- Home income
  (null, 'home', 'income', 'Salary', true),
  (null, 'home', 'income', 'Business Income', true),
  (null, 'home', 'income', 'Other', true),
  -- Business sale
  (null, 'business', 'sale', 'Sales', true),
  -- Business purchase
  (null, 'business', 'purchase', 'Inventory', true),
  -- Business operating_expense
  (null, 'business', 'operating_expense', 'Rent', true),
  (null, 'business', 'operating_expense', 'Electricity', true),
  (null, 'business', 'operating_expense', 'Salaries', true),
  (null, 'business', 'operating_expense', 'Transport', true),
  (null, 'business', 'operating_expense', 'Packaging', true),
  (null, 'business', 'operating_expense', 'Other', true);
