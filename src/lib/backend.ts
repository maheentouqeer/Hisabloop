// Translation layer between the Supabase backend (Anas's schema and RPCs) and
// the shapes the screens already use (src/types.ts). Every read and write the
// app makes goes through this file.

import type { Database } from '../../docs/database.types.ts';
import type {
  BusinessSummary,
  DailyClosingRecord,
  GroceryItem,
  HouseholdMember,
  PaymentMethod,
  Product,
  StockLine,
  Transaction,
  TransactionScope,
  TransactionType,
  Workspace,
  WorkspaceMode,
} from '../types.ts';
import { getInitials } from '../utils/format.ts';
import {
  addDaysISO,
  monthKeyOf,
  monthRange,
  occurredAtFor,
  relativeDayLabel,
  timeLabel,
  toKarachiISODate,
  todayISO,
} from './dates.ts';
import { newRequestId, rpc, RpcError, supabase } from './supabase.ts';

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
type AccountRow = Row<'accounts'>;
type CategoryRow = Row<'categories'>;
type DbTxType = 'income' | 'expense' | 'transfer' | 'sale' | 'purchase' | 'operating_expense';
type HomeTxArgs = {
  p_workspace_id: string;
  p_type: DbTxType;
  p_amount: number;
  p_account_id: string;
  p_to_account_id: string | null;
  p_category_id: string | null;
  p_occurred_at: string;
  p_description: string | null;
  p_visibility: 'private' | 'workspace';
  p_client_request_id: string;
};

/** Everything the app knows about one workspace beyond what the screens show. */
export interface WorkspaceMeta {
  role: 'owner' | 'admin' | 'member' | 'viewer';
  accounts: AccountRow[];
  /** Members' user id -> display name, for "who recorded this". */
  memberNames: Map<string, string>;
}

export interface LoadedWorkspaces {
  workspaces: Workspace[];
  meta: Map<string, WorkspaceMeta>;
}

function fail(error: { message: string } | null): void {
  if (error) throw new RpcError('NETWORK_ERROR', error.message);
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function loadCategories(): Promise<CategoryRow[]> {
  const { data, error } = await supabase.from('categories').select('*').eq('is_active', true);
  fail(error);
  return data ?? [];
}

// Words people (and the AI) use, mapped to the backend's category names.
const CATEGORY_SYNONYMS: Record<string, [RegExp, string][]> = {
  'home:expense': [
    [/grocer|sabzi|rashan|food|kitchen|vegetable|fruit|milk|doodh/i, 'Groceries'],
    [/fuel|petrol|diesel|cng/i, 'Fuel'],
    [/util|bijli|electric|gas|water|internet|bill/i, 'Utilities'],
    [/rent|kiraya/i, 'Rent'],
    [/educat|school|fee|tuition|book/i, 'Education'],
    [/health|medic|doctor|hospital|pharma/i, 'Health'],
    [/transport|travel|ride|fare|uber|careem|bus/i, 'Transport'],
  ],
  'home:income': [
    [/salary|tankhwa|pay/i, 'Salary'],
    [/business|shop|dukan/i, 'Business Income'],
  ],
  'business:sale': [[/.*/, 'Sales']],
  'business:purchase': [[/.*/, 'Inventory']],
  'business:operating_expense': [
    [/rent|kiraya/i, 'Rent'],
    [/electric|bijli|util/i, 'Electricity'],
    [/salar|wage|staff/i, 'Salaries'],
    [/transport|delivery/i, 'Transport'],
    [/packag/i, 'Packaging'],
  ],
};

/** Find the backend category id for a screen/AI category name. */
export function resolveCategoryId(
  categories: CategoryRow[],
  workspaceId: string,
  mode: WorkspaceMode,
  type: DbTxType,
  name: string
): string | null {
  if (type === 'transfer') return null;
  const pool = categories.filter(
    (c) => c.mode === mode && c.transaction_type === type && (c.workspace_id === null || c.workspace_id === workspaceId)
  );
  const clean = name.trim().toLowerCase();
  const exact = pool.find((c) => c.name.toLowerCase() === clean);
  if (exact) return exact.id;
  for (const [pattern, target] of CATEGORY_SYNONYMS[`${mode}:${type}`] ?? []) {
    if (pattern.test(clean)) {
      const hit = pool.find((c) => c.name === target);
      if (hit) return hit.id;
    }
  }
  return pool.find((c) => c.name === 'Other')?.id ?? pool[0]?.id ?? null;
}

/** The backend category name closest to free text (e.g. from the AI). */
export function matchCategoryName(
  categories: CategoryRow[],
  workspaceId: string,
  mode: WorkspaceMode,
  uiType: TransactionType,
  name: string
): string {
  const id = resolveCategoryId(categories, workspaceId, mode, toDbType(mode, uiType), name);
  return categories.find((c) => c.id === id)?.name ?? 'Other';
}

/** Category names a screen should offer for a given entry type. */
export function categoryNames(categories: CategoryRow[], workspaceId: string, mode: WorkspaceMode, uiType: TransactionType): string[] {
  const type = toDbType(mode, uiType);
  return categories
    .filter((c) => c.mode === mode && c.transaction_type === type && (c.workspace_id === null || c.workspace_id === workspaceId))
    .map((c) => c.name);
}

// ---------------------------------------------------------------------------
// Type and payment mapping
// ---------------------------------------------------------------------------

export function toDbType(mode: WorkspaceMode, uiType: TransactionType): DbTxType {
  if (mode === 'home') return uiType === 'Income' || uiType === 'Sale' ? 'income' : 'expense';
  if (uiType === 'Sale' || uiType === 'Income') return 'sale';
  if (uiType === 'Purchase') return 'purchase';
  return 'operating_expense';
}

function toUiType(type: string): TransactionType {
  switch (type) {
    case 'income':
      return 'Income';
    case 'sale':
      return 'Sale';
    case 'purchase':
      return 'Purchase';
    default:
      return 'Expense';
  }
}

function toUiPayment(method: string | undefined): PaymentMethod {
  if (method === 'bank' || method === 'card') return 'Bank / Card';
  if (method === 'other') return 'JazzCash';
  return 'Cash';
}

/** Which shared business account and method a screen payment method uses. */
function businessPayment(meta: WorkspaceMeta, method: PaymentMethod, amount: number) {
  const wantCash = method === 'Cash';
  const account = meta.accounts.find((a) => a.is_active && a.account_type === (wantCash ? 'cash' : 'bank'));
  if (!account) throw new RpcError('NOT_FOUND', `No ${wantCash ? 'cash' : 'bank'} account in this shop.`);
  return {
    account_id: account.id,
    method: wantCash ? 'cash' : method === 'JazzCash' ? 'other' : 'bank',
    amount,
  };
}

// ---------------------------------------------------------------------------
// Workspaces and members
// ---------------------------------------------------------------------------

function toUiRole(role: string): HouseholdMember['role'] {
  if (role === 'owner' || role === 'admin') return 'Admin';
  if (role === 'member') return 'Contributor';
  return 'Member';
}

export async function loadWorkspaces(userId: string, monthKey: string): Promise<LoadedWorkspaces> {
  const { from } = monthRange(monthKey);
  const [ws, members, codes, accounts, budgets, categories] = await Promise.all([
    supabase.from('workspaces').select('*').order('created_at'),
    supabase.from('workspace_members').select('workspace_id, user_id, role, profiles(display_name)').eq('status', 'active'),
    supabase.from('workspace_join_codes').select('workspace_id, code'),
    supabase.from('accounts').select('*'),
    supabase.from('budgets').select('workspace_id, amount, category_id').eq('period_start', from),
    supabase.from('categories').select('id, name'),
  ]);
  for (const r of [ws, members, codes, accounts, budgets, categories]) fail(r.error);

  const categoryName = new Map((categories.data ?? []).map((c) => [c.id, c.name]));
  const meta = new Map<string, WorkspaceMeta>();
  const workspaces: Workspace[] = (ws.data ?? []).map((w) => {
    const wsMembers = (members.data ?? []).filter((m) => m.workspace_id === w.id);
    const memberNames = new Map(wsMembers.map((m) => [m.user_id, m.profiles?.display_name ?? 'Member']));
    const mine = wsMembers.find((m) => m.user_id === userId);
    const wsAccounts = (accounts.data ?? []).filter((a) => a.workspace_id === w.id);
    meta.set(w.id, {
      role: (mine?.role ?? 'viewer') as WorkspaceMeta['role'],
      accounts: wsAccounts,
      memberNames,
    });

    const categoryLimits: Record<string, number> = {};
    for (const b of (budgets.data ?? []).filter((b) => b.workspace_id === w.id)) {
      const name = categoryName.get(b.category_id);
      if (name) categoryLimits[name] = Number(b.amount);
    }
    const cash = wsAccounts.find((a) => a.account_type === 'cash');

    return {
      id: w.id,
      name: w.name,
      shortName: w.name.length > 18 ? `${w.name.slice(0, 16)}…` : w.name,
      mode: w.type as WorkspaceMode,
      joinCode: (codes.data ?? []).find((c) => c.workspace_id === w.id)?.code,
      monthlyBudgetLimit: Object.values(categoryLimits).reduce((s, v) => s + v, 0),
      categoryLimits,
      // Refined to today's opening cash by loadCashOpening once the shop is active.
      openingCash: cash ? Number(cash.opening_balance) : 0,
      members: wsMembers.map((m) => ({
        id: m.user_id,
        name: m.profiles?.display_name ?? 'Member',
        initials: getInitials(m.profiles?.display_name ?? 'M'),
        role: toUiRole(m.role),
      })),
    };
  });
  return { workspaces, meta };
}

/** Create a workspace; for a shop, also set the cash drawer's starting balance. */
export async function createWorkspace(name: string, mode: WorkspaceMode, openingCash = 0): Promise<string> {
  const data = (await rpc('create_workspace', { p_name: name, p_type: mode })) as {
    workspace: { id: string };
    accounts: AccountRow[];
  };
  if (mode === 'business' && openingCash > 0) {
    const cash = data.accounts.find((a) => a.account_type === 'cash');
    if (cash) await rpc('set_opening_balance', { p_account_id: cash.id, p_amount: openingCash });
  }
  return data.workspace.id;
}

export async function joinWorkspace(code: string): Promise<string> {
  const data = (await rpc('join_workspace', { p_code: code })) as { workspace: { id: string } };
  return data.workspace.id;
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export async function loadTransactions(workspace: Workspace, meta: WorkspaceMeta): Promise<Transaction[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select('id, type, amount, occurred_at, description, party_name, visibility, created_by, account_id, categories(name), transaction_payments(method, amount)')
    .eq('workspace_id', workspace.id)
    .eq('status', 'confirmed')
    // Transfers move money between the family's own accounts; they are not
    // income or spending, so the screens' totals must not see them.
    .neq('type', 'transfer')
    .order('occurred_at', { ascending: false })
    .limit(1000);
  fail(error);

  return (data ?? []).map((t) => {
    const iso = toKarachiISODate(t.occurred_at);
    const scope: TransactionScope =
      workspace.mode === 'business' ? 'Shop register' : t.visibility === 'private' ? 'Personal only' : 'Shared household';
    return {
      id: t.id,
      workspaceId: workspace.id,
      type: toUiType(t.type),
      amount: Number(t.amount),
      category: t.categories?.name ?? (t.type === 'purchase' ? 'Stock purchases' : t.type === 'sale' ? 'Sales' : 'Other'),
      description: t.description ?? '',
      dateISO: iso,
      dateLabel: relativeDayLabel(iso),
      timeLabel: timeLabel(t.occurred_at),
      memberName: meta.memberNames.get(t.created_by) ?? 'Member',
      scope,
      paymentMethod: toUiPayment(t.transaction_payments?.[0]?.method),
      partyName: t.party_name ?? undefined,
      monthKey: monthKeyOf(iso),
    };
  });
}

export async function createTransaction(
  tx: Omit<Transaction, 'id'>,
  mode: WorkspaceMode,
  meta: WorkspaceMeta,
  categories: CategoryRow[],
  userId: string,
  source: { aiDraftId?: string } = {}
): Promise<void> {
  const type = toDbType(mode, tx.type);
  const categoryId = resolveCategoryId(categories, tx.workspaceId, mode, type, tx.category);
  const occurredAt = occurredAtFor(tx.dateISO || todayISO());
  const description = tx.description || null;
  const requestId = newRequestId();

  if (mode === 'home') {
    const personal = tx.scope === 'Personal only';
    const account = meta.accounts.find((a) =>
      personal ? a.account_type === 'personal' && a.owner_user_id === userId : a.account_type === 'household'
    );
    if (!account) throw new RpcError('NOT_FOUND', personal ? 'You have no personal account here.' : 'No household account found.');
    const args: HomeTxArgs = {
      p_workspace_id: tx.workspaceId,
      p_type: type,
      p_amount: tx.amount,
      p_account_id: account.id,
      p_to_account_id: null,
      p_category_id: categoryId,
      p_occurred_at: occurredAt,
      p_description: description,
      p_visibility: personal ? 'private' : 'workspace',
      p_client_request_id: requestId,
    };
    if (source.aiDraftId) {
      await rpc('confirm_ai_draft', { p_draft_id: source.aiDraftId, p_items: [toDraftItem(args)] });
    } else {
      await rpc('create_transaction', args as never);
    }
    return;
  }

  const payments = [businessPayment(meta, tx.paymentMethod, tx.amount)];
  if (type === 'sale' || type === 'purchase') {
    await rpc(type === 'sale' ? 'create_sale' : 'create_purchase', {
      p_workspace_id: tx.workspaceId,
      p_items: null,
      p_amount: tx.amount,
      p_payments: payments,
      p_party_name: null,
      p_occurred_at: occurredAt,
      p_description: description,
      p_client_request_id: requestId,
    } as never);
  } else {
    await rpc('create_operating_expense', {
      p_workspace_id: tx.workspaceId,
      p_amount: tx.amount,
      p_category_id: categoryId,
      p_payments: payments,
      p_party_name: null,
      p_occurred_at: occurredAt,
      p_description: description,
      p_client_request_id: requestId,
    } as never);
  }
}

function toDraftItem(args: HomeTxArgs) {
  return {
    type: args.p_type,
    amount: args.p_amount,
    account_id: args.p_account_id,
    to_account_id: args.p_to_account_id,
    category_id: args.p_category_id,
    occurred_at: args.p_occurred_at,
    description: args.p_description,
    visibility: args.p_visibility,
  };
}

export async function updateTransaction(
  tx: Transaction,
  mode: WorkspaceMode,
  categories: CategoryRow[]
): Promise<void> {
  if (mode === 'business') {
    throw new RpcError('VALIDATION_ERROR', 'Shop records cannot be edited. Delete it and record it again.');
  }
  const type = toDbType(mode, tx.type);
  await rpc('update_transaction', {
    p_id: tx.id,
    p_amount: tx.amount,
    p_category_id: resolveCategoryId(categories, tx.workspaceId, mode, type, tx.category),
    p_occurred_at: occurredAtFor(tx.dateISO),
    p_description: tx.description,
    p_visibility: tx.scope === 'Personal only' ? 'private' : 'workspace',
  } as never);
}

/** Confirmed records are never deleted; the backend voids them instead. */
export async function voidTransaction(tx: Transaction, mode: WorkspaceMode): Promise<void> {
  const isStock = mode === 'business' && (tx.type === 'Sale' || tx.type === 'Purchase');
  await rpc(isStock ? 'void_business_transaction' : 'void_transaction', {
    p_id: tx.id,
    p_reason: 'Deleted in app',
  });
}

// ---------------------------------------------------------------------------
// Budgets (home): one budget row per category per month
// ---------------------------------------------------------------------------

export async function saveCategoryBudgets(
  workspaceId: string,
  monthKey: string,
  limits: Record<string, number>,
  categories: CategoryRow[],
  userId: string
): Promise<void> {
  const { from, to } = monthRange(monthKey);
  const { data: existing, error } = await supabase
    .from('budgets')
    .select('id, category_id')
    .eq('workspace_id', workspaceId)
    .eq('period_start', from);
  fail(error);

  for (const [name, amount] of Object.entries(limits)) {
    const categoryId = resolveCategoryId(categories, workspaceId, 'home', 'expense', name);
    if (!categoryId) continue;
    const current = existing?.find((b) => b.category_id === categoryId);
    if (amount > 0 && current) {
      fail((await supabase.from('budgets').update({ amount }).eq('id', current.id)).error);
    } else if (amount > 0) {
      fail(
        (
          await supabase.from('budgets').insert({
            workspace_id: workspaceId,
            category_id: categoryId,
            period_start: from,
            period_end: to,
            amount,
            created_by: userId,
          })
        ).error
      );
    } else if (current) {
      fail((await supabase.from('budgets').delete().eq('id', current.id)).error);
    }
  }
}

// ---------------------------------------------------------------------------
// Grocery list and shopping trip
// ---------------------------------------------------------------------------

/** The household's open list, created on first use. */
export async function ensureActiveList(workspaceId: string, userId: string): Promise<string> {
  const { data, error } = await supabase
    .from('grocery_lists')
    .select('id')
    .eq('workspace_id', workspaceId)
    .in('status', ['active', 'shopping'])
    .order('created_at', { ascending: false })
    .limit(1);
  fail(error);
  if (data?.[0]) return data[0].id;
  const created = await supabase
    .from('grocery_lists')
    .insert({ workspace_id: workspaceId, name: 'Grocery list', created_by: userId })
    .select('id')
    .single();
  fail(created.error);
  return created.data!.id;
}

export async function loadGroceryItems(workspaceId: string, meta: WorkspaceMeta): Promise<GroceryItem[]> {
  const { data, error } = await supabase
    .from('grocery_items')
    .select('*, grocery_lists(status)')
    .eq('workspace_id', workspaceId)
    .neq('status', 'unavailable')
    .order('created_at', { ascending: false })
    .limit(300);
  fail(error);

  return (data ?? [])
    .filter((g) => g.grocery_lists?.status !== 'completed' || g.status === 'purchased')
    .map((g) => {
      const qty = Number(g.quantity);
      const name = (id: string) => (meta.memberNames.get(id) ?? 'Member').split(' ')[0];
      return {
        id: g.id,
        workspaceId,
        name: g.name,
        quantity: String(qty),
        unit: g.unit ?? '',
        // The backend stores per-unit prices; the screens show line totals.
        estimatedPrice: Math.round(Number(g.estimated_price ?? 0) * qty),
        actualPrice: Math.round(Number(g.actual_price ?? g.estimated_price ?? 0) * qty),
        note: g.note ?? undefined,
        addedBy: name(g.added_by),
        purchased: g.status === 'purchased',
        boughtBy: g.status === 'purchased' ? name(g.updated_by) : undefined,
        convertedToExpense: g.grocery_lists?.status === 'completed',
      };
    });
}

function parseQuantity(text: string): number {
  const n = parseFloat(text);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export async function addGroceryItem(item: Omit<GroceryItem, 'id'>, userId: string): Promise<void> {
  const listId = await ensureActiveList(item.workspaceId, userId);
  const qty = parseQuantity(item.quantity);
  const { error } = await supabase.from('grocery_items').insert({
    workspace_id: item.workspaceId,
    list_id: listId,
    name: item.name,
    quantity: qty,
    unit: item.unit || null,
    note: item.note ?? null,
    estimated_price: item.estimatedPrice > 0 ? item.estimatedPrice / qty : null,
    added_by: userId,
    updated_by: userId,
  });
  fail(error);
}

export async function updateGroceryItem(
  item: GroceryItem,
  patch: { purchased?: boolean; actualPrice?: number; removed?: boolean }
): Promise<void> {
  const qty = parseQuantity(item.quantity);
  const update: Database['public']['Tables']['grocery_items']['Update'] = {};
  if (patch.removed) update.status = 'unavailable';
  if (patch.purchased !== undefined) update.status = patch.purchased ? 'purchased' : 'needed';
  if (patch.actualPrice !== undefined) update.actual_price = patch.actualPrice / qty;
  const { error } = await supabase.from('grocery_items').update(update).eq('id', item.id);
  fail(error);
}

/**
 * Record purchased items as ONE household expense (the backend's
 * complete_shopping_trip), then carry the still-needed items over to a fresh
 * list, because completing a trip closes the whole list.
 */
export async function completeShoppingTrip(
  workspaceId: string,
  purchased: GroceryItem[],
  meta: WorkspaceMeta,
  userId: string
): Promise<number> {
  const listId = await ensureActiveList(workspaceId, userId);
  const household = meta.accounts.find((a) => a.account_type === 'household' && a.is_active);
  if (!household) throw new RpcError('NOT_FOUND', 'No household account found.');
  const total = purchased.reduce((s, i) => s + (i.actualPrice || i.estimatedPrice), 0);

  const { data: leftovers, error } = await supabase
    .from('grocery_items')
    .select('id')
    .eq('list_id', listId)
    .eq('status', 'needed');
  fail(error);
  const purchasedIds = new Set(purchased.map((p) => p.id));
  const stillNeeded = (leftovers ?? []).filter((l) => !purchasedIds.has(l.id));

  await rpc('complete_shopping_trip', {
    p_list_id: listId,
    p_items: purchased.map((i) => ({
      item_id: i.id,
      status: 'purchased',
      actual_price: (i.actualPrice || i.estimatedPrice) / parseQuantity(i.quantity),
    })),
    p_account_id: household.id,
    p_actual_total: total,
    p_receipt_id: null,
    p_client_request_id: newRequestId(),
  } as never);

  if (stillNeeded.length > 0) {
    const nextList = await ensureActiveList(workspaceId, userId);
    const { error: moveError } = await supabase
      .from('grocery_items')
      .update({ list_id: nextList })
      .in('id', stillNeeded.map((s) => s.id));
    fail(moveError);
  }
  return total;
}

// ---------------------------------------------------------------------------
// Workspace switcher cards
// ---------------------------------------------------------------------------

/** Pakistan-time start of a YYYY-MM-DD day, as a timestamp. */
function karachiDayStart(iso: string): string {
  return `${iso}T00:00:00+05:00`;
}

/**
 * The one number each switcher card shows, for every workspace (not just the
 * open one): a Home's expenses this month, a Shop's sales today.
 */
export async function loadWorkspaceCardStats(workspaces: Workspace[], monthKey: string): Promise<Record<string, number>> {
  const homeIds = workspaces.filter((w) => w.mode === 'home').map((w) => w.id);
  const shopIds = workspaces.filter((w) => w.mode === 'business').map((w) => w.id);
  const { from, to } = monthRange(monthKey);
  const today = todayISO();
  const [home, shop] = await Promise.all([
    homeIds.length
      ? supabase
          .from('transactions')
          .select('workspace_id, amount')
          .in('workspace_id', homeIds)
          .eq('status', 'confirmed')
          .eq('type', 'expense')
          .gte('occurred_at', karachiDayStart(from))
          .lt('occurred_at', karachiDayStart(addDaysISO(to, 1)))
      : Promise.resolve({ data: [], error: null }),
    shopIds.length
      ? supabase
          .from('transactions')
          .select('workspace_id, amount')
          .in('workspace_id', shopIds)
          .eq('status', 'confirmed')
          .eq('type', 'sale')
          .gte('occurred_at', karachiDayStart(today))
          .lt('occurred_at', karachiDayStart(addDaysISO(today, 1)))
      : Promise.resolve({ data: [], error: null }),
  ]);
  fail(home.error);
  fail(shop.error);
  const totals: Record<string, number> = {};
  for (const row of [...(home.data ?? []), ...(shop.data ?? [])]) {
    totals[row.workspace_id] = (totals[row.workspace_id] ?? 0) + Number(row.amount);
  }
  return totals;
}

// ---------------------------------------------------------------------------
// Shop products, stock sales and purchases
// ---------------------------------------------------------------------------

export async function loadProducts(workspaceId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, unit, current_qty, avg_unit_cost, selling_price, reorder_level')
    .eq('workspace_id', workspaceId)
    .eq('is_active', true)
    .order('name');
  fail(error);
  return (data ?? []).map((p) => ({
    id: p.id,
    workspaceId,
    name: p.name,
    unit: p.unit,
    currentQty: Number(p.current_qty),
    avgUnitCost: Number(p.avg_unit_cost),
    sellingPrice: Number(p.selling_price),
    reorderLevel: Number(p.reorder_level),
  }));
}

export interface ProductInput {
  name: string;
  unit: string;
  sellingPrice?: number;
  reorderLevel?: number;
}

/** Add a product (stock starts at 0; only purchases add stock). Returns its id. */
export async function createProduct(workspaceId: string, input: ProductInput): Promise<string> {
  const { data, error } = await supabase
    .from('products')
    .insert({
      workspace_id: workspaceId,
      name: input.name.trim(),
      unit: input.unit.trim() || 'pcs',
      selling_price: Math.max(0, input.sellingPrice ?? 0),
      reorder_level: Math.max(0, input.reorderLevel ?? 0),
    })
    .select('id')
    .single();
  fail(error);
  return data!.id;
}

export async function updateProduct(productId: string, input: ProductInput): Promise<void> {
  const { error } = await supabase
    .from('products')
    .update({
      name: input.name.trim(),
      unit: input.unit.trim() || 'pcs',
      selling_price: Math.max(0, input.sellingPrice ?? 0),
      reorder_level: Math.max(0, input.reorderLevel ?? 0),
    })
    .eq('id', productId);
  fail(error);
}

export interface StockEntry {
  workspaceId: string;
  lines: StockLine[];
  paymentMethod: PaymentMethod;
  partyName?: string;
  description?: string;
  dateISO: string;
}

/**
 * Record a sale or a stock purchase with product lines. The backend moves the
 * stock, keeps the weighted-average cost, snapshots each sold item's cost (for
 * profit) and refuses to sell more than is in stock.
 */
export async function recordStockEntry(kind: 'sale' | 'purchase', entry: StockEntry, meta: WorkspaceMeta): Promise<void> {
  if (entry.lines.length === 0) throw new RpcError('VALIDATION_ERROR', 'Add at least one product.');
  const total = Math.round(entry.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0) * 100) / 100;
  if (total <= 0) throw new RpcError('VALIDATION_ERROR', 'The total must be greater than Rs. 0.');
  await rpc(kind === 'sale' ? 'create_sale' : 'create_purchase', {
    p_workspace_id: entry.workspaceId,
    p_items: entry.lines.map((l) => ({ product_id: l.productId, quantity: l.quantity, unit_price: l.unitPrice })),
    p_amount: total,
    p_payments: [businessPayment(meta, entry.paymentMethod, total)],
    p_party_name: entry.partyName?.trim() || null,
    p_occurred_at: occurredAtFor(entry.dateISO),
    p_description: entry.description?.trim() || null,
    p_client_request_id: newRequestId(),
  } as never);
}

/** Shop totals for a date range, including real profit, from the backend. */
export async function loadBusinessSummary(workspaceId: string, from: string, to: string): Promise<BusinessSummary> {
  const d = (await rpc('get_business_summary', { p_workspace_id: workspaceId, p_from: from, p_to: to } as never)) as {
    revenue: number;
    purchases: number;
    operating_expenses: { total: number };
    cogs: number | null;
    gross_profit: number | null;
    operating_profit: number | null;
    data_complete: boolean;
    low_stock: { product_id: string; name: string; unit: string; current_qty: number; reorder_level: number }[];
  };
  const num = (v: number | null) => (v === null || v === undefined ? null : Number(v));
  return {
    revenue: Number(d.revenue ?? 0),
    purchases: Number(d.purchases ?? 0),
    operatingExpenses: Number(d.operating_expenses?.total ?? 0),
    cogs: num(d.cogs),
    grossProfit: num(d.gross_profit),
    operatingProfit: num(d.operating_profit),
    dataComplete: Boolean(d.data_complete),
    lowStock: (d.low_stock ?? []).map((p) => ({
      productId: p.product_id,
      name: p.name,
      unit: p.unit,
      currentQty: Number(p.current_qty),
      reorderLevel: Number(p.reorder_level),
    })),
  };
}

// ---------------------------------------------------------------------------
// Shop cash closing
// ---------------------------------------------------------------------------

function cashAccount(meta: WorkspaceMeta): AccountRow {
  const cash = meta.accounts.find((a) => a.account_type === 'cash' && a.is_active);
  if (!cash) throw new RpcError('NOT_FOUND', 'No cash account in this shop.');
  return cash;
}

/** Cash in the drawer at the start of today, as the backend computes it. */
export async function loadCashOpening(meta: WorkspaceMeta): Promise<number> {
  const data = (await rpc('get_cash_closing', { p_account_id: cashAccount(meta).id, p_date: todayISO() })) as {
    opening_cash: number;
  };
  return Number(data.opening_cash);
}

export async function loadClosings(workspaceId: string): Promise<DailyClosingRecord[]> {
  const { data, error } = await supabase
    .from('cash_closings')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('closing_date', { ascending: false })
    .limit(60);
  fail(error);
  return (data ?? []).map((c) => ({
    id: c.id,
    workspaceId,
    dateISO: c.closing_date,
    dateLabel: relativeDayLabel(c.closing_date),
    openingCash: Number(c.opening_cash),
    cashSales: Number(c.cash_in),
    cashExpenses: Number(c.cash_out),
    cashPurchases: 0,
    nonCashExcluded: 0,
    expectedClosingCash: Number(c.expected_cash),
    actualClosingCash: Number(c.counted_cash),
    difference: Number(c.difference),
    closedAt: timeLabel(c.updated_at),
    status: 'Closed',
  }));
}

export async function saveClosing(meta: WorkspaceMeta, countedCash: number): Promise<void> {
  await rpc('save_cash_closing', {
    p_account_id: cashAccount(meta).id,
    p_date: todayISO(),
    p_counted_cash: countedCash,
    p_note: null,
  } as never);
}
