# HisabSaathi Backend Handoff

## Demo Accounts (for local/dev testing)
- `demo.father@example.com` (Home & Business owner)
- `demo.mother@example.com` (Home member)
- `demo.outsider@example.com` (Not a member of either workspace)

Run the demo seed & test scripts:
```powershell
node --env-file=.env scripts/seed-and-test.mjs
node --env-file=.env scripts/test-extra.mjs
```

---

## RPC Contract & Error Codes
Every RPC returns `jsonb`:
- Success: `{ "ok": true, "data": { ... }, "error": null }`
- Error: `{ "ok": false, "data": null, "error": { "code": "...", "message": "..." } }`

Error codes:
`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `DUPLICATE_REQUEST`, `INTERNAL_ERROR`.

Example (`supabase-js`):
```js
const { data, error } = await supabase.rpc('create_transaction', {
  p_workspace_id: workspaceId,
  p_type: 'expense',
  p_amount: 500,
  p_account_id: accountId,
  p_to_account_id: null,
  p_category_id: categoryId,
  p_occurred_at: null,
  p_description: 'Groceries',
  p_visibility: 'workspace',
  p_client_request_id: crypto.randomUUID()
});
if (error) throw error;
if (!data.ok) throw new Error(`${data.error.code}: ${data.error.message}`);
```

---

## RPC Reference

### Workspaces, Members & Accounts
- `create_workspace(p_name, p_type)` — `p_type`: `'home' | 'business'`. Returns `{ workspace, join_code, accounts }`.
- `join_workspace(p_code)` — Joins as `member`. Returns `{ workspace, membership }`.
- `set_member_role(p_workspace_id, p_user_id, p_role)` — `p_role`: `'admin' | 'member' | 'viewer'`. Owner can set any non-owner; admin can only set `member`/`viewer`. Returns `{ membership }`.
- `remove_member(p_workspace_id, p_user_id)` — Marks member `removed` and rotates `workspace_join_codes.code`. Returns `{ membership, join_code }`.
- `set_opening_balance(p_account_id, p_amount)` — `p_amount >= 0`. Returns `{ account }`.
- `get_account_balances(p_workspace_id)` — Returns `{ accounts }` (only caller-visible accounts with `balance`).

### Home Transactions & Reports
- `create_transaction(p_workspace_id, p_type, p_amount, p_account_id, p_to_account_id, p_category_id, p_occurred_at, p_description, p_visibility, p_client_request_id)` — `p_type`: `'income' | 'expense' | 'transfer'`. Returns `{ transaction, duplicate }`.
- `update_transaction(p_id, p_amount, p_category_id, p_occurred_at, p_description)` — Confirmed `income/expense/transfer` only. Returns `{ transaction }`.
- `void_transaction(p_id, p_reason)` — `income/expense/transfer/operating_expense`. Returns `{ transaction }`.
- `get_home_summary(p_workspace_id, p_from, p_to)` — Dates in `YYYY-MM-DD` (Asia/Karachi, inclusive). Returns `{ period, shared: { ..., net }, mine: { ..., net }, budgets }`.

### Grocery & Shopping
- `complete_shopping_trip(p_list_id, p_items, p_account_id, p_actual_total, p_receipt_id, p_client_request_id)` — `p_items`: `[{ item_id, status, actual_price, substitute_name }]`. `p_account_id` must be a shared active account. Returns `{ trip, transaction, list, duplicate }`.

### Business & Inventory
- `create_sale(p_workspace_id, p_items, p_amount, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` — `p_items`: `[{ product_id, name, quantity, unit, unit_price }]` (optional). `p_payments`: `[{ account_id, method, amount }]`. Returns `{ transaction, items, payments, duplicate }`.
- `create_purchase(p_workspace_id, p_items, p_amount, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` — Same shape as `create_sale`. Updates stock & weighted average cost. Returns `{ transaction, items, payments, duplicate }`.
- `create_operating_expense(p_workspace_id, p_amount, p_category_id, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` — Returns `{ transaction, payments, duplicate }`.
- `add_payment(p_transaction_id, p_account_id, p_method, p_amount, p_client_request_id)` — `p_method`: `'cash' | 'card' | 'bank' | 'other'`. Returns `{ payment, transaction, duplicate }`.
- `void_business_transaction(p_id, p_reason)` — Voids `sale` or `purchase` and reverses stock. Returns `{ transaction }`.
- `adjust_stock(p_product_id, p_quantity, p_unit_cost, p_client_request_id)` — Owner/admin only. `p_quantity` signed, non-zero. Returns `{ product, movement, duplicate }`.
- `get_business_summary(p_workspace_id, p_from, p_to)` — Returns `{ period, revenue, cash_received, digital_received, receivables, payables, purchases, operating_expenses, cogs, gross_profit, operating_profit, data_complete, low_stock }`.
- `get_cash_closing(p_account_id, p_date)` — Shared `cash` account in business workspace. Returns `{ account_id, closing_date, opening_cash, cash_in, cash_out, expected_cash, saved_closing }`.
- `save_cash_closing(p_account_id, p_date, p_counted_cash, p_note)` — Recomputes figures on server and upserts. Returns `{ cash_closing }`.

### Receipts
- `find_duplicate_receipt(p_workspace_id, p_file_hash)` — Returns `{ is_duplicate, existing_receipt }`. Warning only.

### AI Drafts
- `confirm_ai_draft(p_draft_id, p_items)` — Creator only. `p_items`: array of objects matching `create_transaction` fields (`type, amount, account_id, to_account_id, category_id, occurred_at, description, visibility`). Returns `{ draft, transactions, duplicate }`.

---

## Direct Table Access (RLS)
- **Read-only (`SELECT`)**: `workspaces`, `workspace_members`, `workspace_join_codes` (owner/admin), `accounts`, `transactions`, `transaction_payments`, `transaction_audit`, `cash_closings`, `sale_items`, `purchase_items`, `stock_movements`, `shopping_trips`.
- **`profiles`**: `SELECT` own + co-members; `UPDATE` `(display_name, preferred_language)` own.
- **`categories`**: `SELECT` system + workspace; `INSERT`, `UPDATE (name, is_active)` by owner/admin.
- **`products`**: `SELECT`; `INSERT (workspace_id, name, unit, reorder_level, selling_price, is_active)` and `UPDATE (name, unit, reorder_level, selling_price, is_active)` by owner/admin/member (never `current_qty` or `avg_unit_cost`).
- **`budgets`**: `SELECT`; `INSERT`, `UPDATE (category_id, account_id, period_start, period_end, amount)`, `DELETE` by owner/admin (home only).
- **`grocery_lists` & `grocery_items`**: `SELECT`; `INSERT` and `UPDATE` by owner/admin/member (enabled on `supabase_realtime`).
- **`recurring_items`**: `SELECT`; `INSERT` and `UPDATE` by owner/admin/member (home workspace & home expense category only; in-app reminders only).
- **`receipts`**: `SELECT` and `INSERT` by creator (`storage_path` must start with `workspace_id::text || '/'`).
- **`ai_drafts`**: `SELECT` and `INSERT` (as `status = 'pending'`) by creator; `UPDATE (status)` only to `'cancelled'`.

---

## Receipt Storage
- Private bucket: `receipts` (max 5 MB; `image/jpeg`, `image/png`, `image/webp`, `application/pdf`).
- Upload path format: `${workspaceId}/${userId}/${filename}`.
- Users can `INSERT` and `SELECT` objects only inside their own `${workspaceId}/${userId}/` folder for workspaces where they are an active member.

---

## AI Workflow (Edge Function -> Frontend -> Backend)
1. **AI Edge Function** inserts a row into `public.ai_drafts` with `status = 'pending'`, `input_type` (`'text' | 'voice' | 'receipt'`), `raw_text`, and `parsed_payload`.
2. **Frontend** shows the parsed draft to the user for review/editing, then calls `supabase.rpc('confirm_ai_draft', { p_draft_id, p_items })`.
3. `confirm_ai_draft` atomically validates and inserts all items (setting `source = 'receipt'` for receipt drafts, else `'ai'`) and marks the draft `'confirmed'`.
