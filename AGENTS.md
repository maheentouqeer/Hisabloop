# HisabSaathi Backend Rules

## Project
HisabSaathi: bookkeeping app for households (Home mode) and small shops (Business mode).
This repository is the BACKEND ONLY. Frontend and the AI Edge Function are built by other team members.

## Stack
- Supabase cloud: Postgres, Auth (email/password), RLS, Storage, SQL functions (RPC).
- No Express or separate REST server. Clients use supabase-js (table reads + RPC).
- Schema changes only as SQL files in supabase/migrations (create with `npx supabase migration new <name>`).
- Never edit a migration that has already been pushed. Add a new one.

## How to work
- Do only what the current prompt asks. No extra features, tables or refactors.
- You run terminal commands yourself. Always non-interactive (add --yes where supported). Commands must never wait for input.
- If a command takes more than 60 seconds or asks for a password or input, stop it and tell the user.
- `db push`: first run `npx supabase db push --dry-run` and show the result. Push only after the user replies "push".
- Never run `db reset` or anything that deletes data.
- Do not install packages or start Docker unless asked.
- Never write secret keys into any file.
- End each task with: files changed, commands to run, how to verify (SQL to paste in the Supabase SQL editor). Keep it short.

## Database conventions
- snake_case. UUID primary keys (gen_random_uuid()). created_at and updated_at (timestamptz).
- Money: numeric(12,2), never float. Currency ISO code, default PKR. Amounts > 0.
- Every tenant table has workspace_id (child tables too).
- Date grouping and "today" use timezone Asia/Karachi.

## Security (every migration)
- Enable RLS on every table in public. Default deny.
- Add explicit GRANTs for `authenticated` and `service_role`. New tables are NOT exposed automatically. No grants to `anon`.
- Membership checks go in SECURITY DEFINER helper functions in a `private` schema (avoids RLS recursion).
- Every SECURITY DEFINER function: `set search_path = ''`, check auth.uid() and membership inside, revoke execute from public and anon.
- Take user identity from auth.uid() only. Never trust a client-supplied created_by or role.
- Cross-table references (account, category, product) must belong to the same workspace.
- Financial tables are written only through RPC functions. Clients get select only on them.

## Roles
- owner: everything in the workspace.
- admin: manage members, accounts, categories, budgets and all shared records.
- member: create records; edit or void only their own.
- viewer: read only.
- Private personal records are visible ONLY to the personal account's owner, not even to the workspace owner.
- Members join a workspace with a join code. Joining gives role `member`.

## Financial rules
- Home transaction types: income, expense, transfer.
- Business transaction types: sale, purchase, operating_expense, transfer.
- Stock corrections are stock_movements of type adjustment, not transactions.
- A transfer is ONE row: account_id (from) and to_account_id (to). It is never income or expense.
- A household contribution is a transfer with visibility `workspace`. It must not reveal the private source account's balance.
- Confirmed records are never deleted. Void them (who, when, why). Reports and balances exclude voided rows.
- Duplicate protection: client_request_id on writes, unique per (workspace_id, created_by).
- Multi-row writes are atomic.

## Business rules
- sale_items and purchase_items hold line items. sale_items stores a unit_cost snapshot.
- transaction_payments holds payment splits (account, method, amount, paid_at).
- payment_status: paid, partial, unpaid. party_name is free text for customer or supplier. No khata ledger.
- Cash balance comes from payments actually made, not from sale or purchase totals.
- Product cost uses weighted average. A sale cannot take stock below zero.
- Gross profit = revenue - COGS. If any sold item lacks cost or a sale has no items, return gross_profit as null with data_complete = false.
- Never treat inventory purchases as COGS.

## RPC contract
- Return jsonb: {"ok": true, "data": {...}, "error": null} or {"ok": false, "data": null, "error": {"code": "...", "message": "..."}}.
- Codes: UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, VALIDATION_ERROR, DUPLICATE_REQUEST, INTERNAL_ERROR.
- An error must leave no partial writes. Do not expose SQL error text to clients.
- All report totals are calculated in the database.

## AI boundary
- The AI Edge Function (another developer) only creates rows in ai_drafts.
- Only the confirm_ai_draft RPC (ours) turns a draft into transactions, after user approval.

## Out of scope for now
Cash closing, recurring bills, khata ledger, payment gateways, barcode, multi-currency conversion.