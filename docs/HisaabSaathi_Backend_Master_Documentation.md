# HisaabSaathi — Backend Technical Documentation & Developer Handoff

**Document Version:** 1.0.0  
**Generated:** 2026-12-17 (Asia/Karachi)  
**Project:** HisaabSaathi (`hisaab-loop`)  
**Supabase Project Ref:** `qeudnbkdidaapoubyygs`  
**Prepared For:** Maheen, Usman, and the Frontend / AI Engineering Team  

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Project Overview and Technology Stack](#2-project-overview-and-technology-stack)
3. [System Architecture](#3-system-architecture)
4. [Complete Database Schema](#4-complete-database-schema)
5. [Every Table: Columns, Types, Defaults, Relationships and Constraints](#5-every-table-columns-types-defaults-relationships-and-constraints)
6. [Foreign Keys and Indexes](#6-foreign-keys-and-indexes)
7. [Complete RLS and Database Security Audit](#7-complete-rls-and-database-security-audit)
8. [User Authentication and Authorization](#8-user-authentication-and-authorization)
9. [Workspace and Membership System](#9-workspace-and-membership-system)
10. [All RPC Functions with Parameters, Return Values and Examples](#10-all-rpc-functions-with-parameters-return-values-and-examples)
11. [Triggers, Helper Functions and Automation Logic](#11-triggers-helper-functions-and-automation-logic)
12. [Home Workspace Business Logic](#12-home-workspace-business-logic)
13. [Business Workspace Business Logic](#13-business-workspace-business-logic)
14. [Personal and Shared Accounts](#14-personal-and-shared-accounts)
15. [Income, Expenses, Sales and Purchases](#15-income-expenses-sales-and-purchases)
16. [Inventory and Stock Validation](#16-inventory-and-stock-validation)
17. [Cash Closing and Opening Balances](#17-cash-closing-and-opening-balances)
18. [Payments and Recurring Items](#18-payments-and-recurring-items)
19. [Receipt Upload and Storage Security](#19-receipt-upload-and-storage-security)
20. [Dashboard Summary Calculations](#20-dashboard-summary-calculations)
21. [Error Codes and Error Handling](#21-error-codes-and-error-handling)
22. [Database Types and TypeScript Integration](#22-database-types-and-typescript-integration)
23. [Frontend Integration Instructions with Practical Code Examples](#23-frontend-integration-instructions-with-practical-code-examples)
24. [Authentication Integration](#24-authentication-integration)
25. [Supabase Client Configuration](#25-supabase-client-configuration)
26. [Testing Documentation and Actual Test Results](#26-testing-documentation-and-actual-test-results)
27. [Production Security Audit](#27-production-security-audit)
28. [Known Limitations, Risks and Pending Issues](#28-known-limitations-risks-and-pending-issues)
29. [Developer Responsibilities and Team Handoff](#29-developer-responsibilities-and-team-handoff)
30. [Step-by-Step Integration Roadmap](#30-step-by-step-integration-roadmap)
31. [Final Developer Checklist](#31-final-developer-checklist)
32. [Useful Commands and Troubleshooting Guide](#32-useful-commands-and-troubleshooting-guide)
33. [Glossary of Technical Terms](#33-glossary-of-technical-terms)

---

## 1. Executive Summary

**HisaabSaathi** is a dual-mode bookkeeping backend built on **Supabase (PostgreSQL 17, Auth, RLS, Storage, Realtime, and PL/pgSQL RPCs)**. It powers two distinct workspace modes within a single multi-tenant architecture:

- **Home Mode (`home`)**: Household expense tracking, personal vs. shared accounts, private personal transactions, household contributions (personal-to-shared transfers), monthly/custom category budgets, shared grocery lists with real-time sync, shopping trip checkouts, and recurring bill reminders.
- **Business Mode (`business`)**: Small-shop bookkeeping with itemized and non-itemized sales/purchases, operating expenses, split payment tracking (`cash`, `card`, `bank`, `other`), weighted-average inventory costing, stock movement ledger, daily cash closings, and gross/operating profit reporting.

All financial mutations are **RPC-only** (`SECURITY DEFINER` functions in `public` backed by `private` schema helpers), atomic, idempotent via `client_request_id`, and protected by Row-Level Security (RLS) across all **21 public tables** (verified on remote project `qeudnbkdidaapoubyygs`).

> **Scope Note:** This repository (`Hisaab-loop`) is the **backend only**. The frontend web/mobile app and the AI Edge Function (which populates `public.ai_drafts`) are developed separately and integrate via `@supabase/supabase-js` and the RPC contract documented here.

---

## 2. Project Overview and Technology Stack

| Component | Technology / Version | Purpose |
| :--- | :--- | :--- |
| **Database** | Supabase Managed PostgreSQL 17 | Multi-tenant relational data, triggers, constraints, RPCs |
| **Authentication** | Supabase Auth (Email/Password) | User identity (`auth.uid()`), JWT sessions |
| **Authorization** | PostgreSQL RLS + `private` `SECURITY DEFINER` helpers | Default-deny tenant & privacy isolation |
| **API Layer** | PostgREST + 22 `public` PL/pgSQL RPCs | Direct `SELECT` on allowed tables; RPC-only financial writes |
| **Storage** | Supabase Storage (`receipts` private bucket) | Receipt image/PDF uploads (5 MB max) |
| **Realtime** | `supabase_realtime` publication | Live sync for `grocery_lists` and `grocery_items` |
| **Client SDK** | `@supabase/supabase-js` (`^2.120.1`) | Frontend & test script client |
| **CLI** | `supabase` (`^3.6.0`) | Migrations, dry-runs, type generation |
| **Timezone & Currency** | `Asia/Karachi`, `PKR` (`numeric(12,2)`) | Date grouping, "today" calculations, exact decimal money |

### Chronological Migration History

| # | Migration File | Scope |
| :--- | :--- | :--- |
| 1 | `20261217100120_core_schema.sql` | `private` schema, `profiles`, `workspaces`, `workspace_members`, `workspace_join_codes`, `accounts`, `categories`, auth trigger + backfill, `create_workspace`, `join_workspace`, `set_opening_balance`, system category seeds |
| 2 | `20261217120000_domain_schema.sql` | `receipts`, `ai_drafts`, `transactions`, `transaction_payments`, `products`, `sale_items`, `purchase_items`, `stock_movements`, `budgets`, `grocery_lists`, `grocery_items`, `shopping_trips`, composite FKs, validation triggers, RLS |
| 3 | `20261217140000_transactions_reports.sql` | `private.insert_transaction`, `create_transaction`, `update_transaction`, `void_transaction`, `confirm_ai_draft`, `get_account_balances`, `get_home_summary`, `receipts` storage bucket & policies |
| 4 | `20261217160000_shopping_business.sql` | `client_request_id` on `transaction_payments` & `stock_movements`, `complete_shopping_trip`, `create_sale`, `create_purchase`, `create_operating_expense`, `add_payment`, `void_business_transaction`, `adjust_stock`, `get_business_summary` |
| 5 | `20261217180000_prd_gaps.sql` | `cash_closings` (`get_cash_closing`, `save_cash_closing`), `recurring_items`, `set_member_role`, `remove_member`, `transaction_audit` + trigger, `find_duplicate_receipt`, `supabase_realtime` publication, `get_home_summary` updated with `net` |

---

## 3. System Architecture

```
+-----------------------------------------------------------------------+
|                        CLIENT APPLICATIONS                            |
|   Frontend (React / Next.js / Mobile)      AI Edge Function           |
|   - Uses VITE_SUPABASE_PUBLISHABLE_KEY     - Inserts into ai_drafts   |
|   - Authenticated JWT (auth.uid())         - Never writes transactions|
+-------------------+-----------------------------------+---------------+
                    |                                   |
                    v                                   v
+-----------------------------------------------------------------------+
|                   SUPABASE GATEWAY (PostgREST + Auth + Storage)       |
|   - Verifies JWT -> sets auth.uid()                                   |
|   - Enforces table GRANTs (no anon access; explicit authenticated)    |
+-------------------+-----------------------------------+---------------+
                    |                                   |
        +-----------+-----------+           +-----------+-----------+
        |                       |           |                       |
        v                       v           v                       v
+---------------+       +---------------+   +---------------+   +---------------+
| Direct Table  |       | 22 Public RPC |   | Storage       |   | Realtime      |
| SELECT /      |       | Functions     |   | Bucket:       |   | Publication:  |
| Limited Writes|       | (SECURITY     |   | receipts      |   | grocery_lists |
| (RLS Enforced)|       |  DEFINER)     |   | (Private 5MB) |   | grocery_items |
+-------+-------+       +-------+-------+   +---------------+   +---------------+
        |                       |
        v                       v
+-----------------------------------------------------------------------+
|                 POSTGRESQL 17 (public + private schemas)              |
|   - 21 public tables (100% RLS enabled)                               |
|   - private.is_member(), private.has_role(), private.insert_transaction|
|   - Composite FKs (workspace_id, x_id) prevent cross-tenant linking   |
|   - Validation triggers + transaction_audit after-update trigger      |
+-----------------------------------------------------------------------+
```

### Architectural Principles
1. **No Express / REST middleware**: Clients talk directly to Supabase PostgREST and RPCs.
2. **Tenant Isolation by Design**: Every tenant table carries `workspace_id`, and child tables use composite foreign keys `(workspace_id, parent_id)` so cross-workspace references are impossible at the database constraint level.
3. **Financial Write Protection**: Clients only have `SELECT` on `transactions`, `transaction_payments`, `sale_items`, `purchase_items`, `stock_movements`, `shopping_trips`, `cash_closings`, and `transaction_audit`. All writes go through atomic, idempotent RPCs.
4. **AI Boundary**: The AI Edge Function only writes `pending` rows into `ai_drafts`. Only `confirm_ai_draft` (called after user approval) converts a draft into confirmed `transactions`.

---

## 4. Complete Database Schema

Verified on remote project `qeudnbkdidaapoubyygs`: **21 tables** in `public`, all with `rowsecurity = true`.

### Entity Relationship Overview

```
auth.users ──(1:1)──▶ profiles
                         │
                         ▼
workspaces ◀──(N:M)── workspace_members
    │  ▲
    │  └──(1:1)── workspace_join_codes
    │
    ├──▶ accounts (personal | household | cash | bank | other)
    ├──▶ categories (workspace_id NULL = system default)
    ├──▶ budgets (home only)
    ├──▶ recurring_items (home only)
    ├──▶ grocery_lists ──▶ grocery_items
    │         │
    │         └──▶ shopping_trips ──▶ transactions
    │
    ├──▶ receipts ◀── transactions ──▶ transaction_audit
    ├──▶ ai_drafts ──┘      │
    │                       ├──▶ transaction_payments ──▶ accounts
    │                       ├──▶ sale_items ──────────▶ products
    │                       ├──▶ purchase_items ────────▶ products
    │                       └──▶ stock_movements ───────▶ products
    └──▶ cash_closings ──▶ accounts (cash)
```

---

## 5. Every Table: Columns, Types, Defaults, Relationships and Constraints

All tables include `created_at timestamptz not null default now()` and `updated_at timestamptz not null default now()` (except `transaction_audit` which is append-only with `changed_at`). All money/quantity columns use `numeric(12,2)` and reject `NaN`.

| # | Table | Key Columns & Types | Key Constraints & Defaults |
| :--- | :--- | :--- | :--- |
| 1 | `profiles` | `id` (uuid PK -> `auth.users`), `display_name` (text), `preferred_language` (text) | `preferred_language` default `'en'`; non-empty `display_name` |
| 2 | `workspaces` | `id` (uuid PK), `name` (text), `type` (`'home'\|'business'`), `owner_id` (uuid -> `profiles`), `currency_code` (text) | `currency_code` default `'PKR'`, length 3 |
| 3 | `workspace_members` | `id` (uuid PK), `workspace_id`, `user_id` (-> `profiles`), `role` (`'owner'\|'admin'\|'member'\|'viewer'`), `status` (`'active'\|'removed'`), `joined_at` | `unique (workspace_id, user_id)`; `status` default `'active'` |
| 4 | `workspace_join_codes` | `workspace_id` (uuid PK -> `workspaces`), `code` (text unique) | `char_length(code) = 8` |
| 5 | `accounts` | `id` (uuid PK), `workspace_id`, `name`, `account_type` (`'personal'\|'household'\|'cash'\|'bank'\|'other'`), `owner_user_id` (nullable), `is_shared` (bool), `opening_balance` (numeric(12,2)), `currency_code`, `is_active` (bool) | `opening_balance >= 0` & `<> 'NaN'`; `personal` requires `owner_user_id` & `is_shared = false`; non-personal requires `owner_user_id is null` & `is_shared = true`; `unique (workspace_id, id)` |
| 6 | `categories` | `id` (uuid PK), `workspace_id` (nullable -> `workspaces`), `mode` (`'home'\|'business'`), `transaction_type` (`'income'\|'expense'\|'sale'\|'purchase'\|'operating_expense'`), `name`, `is_active` (bool) | `mode` must match `transaction_type`; unique `(mode, transaction_type, lower(name))` for system (`workspace_id is null`) and per workspace |
| 7 | `receipts` | `id` (uuid PK), `workspace_id`, `uploaded_by` (-> `profiles`), `storage_path`, `file_hash`, `extracted_payload` (jsonb), `processing_status` (`'pending'\|'processing'\|'completed'\|'failed'`) | `unique (workspace_id, id)`; non-empty `storage_path` |
| 8 | `ai_drafts` | `id` (uuid PK), `workspace_id`, `created_by` (-> `profiles`), `input_type` (`'text'\|'voice'\|'receipt'`), `raw_text`, `parsed_payload` (jsonb), `status` (`'pending'\|'confirmed'\|'cancelled'\|'expired'`), `expires_at` | `expires_at` default `now() + 24 hours`; `unique (workspace_id, id)` |
| 9 | `transactions` | `id` (uuid PK), `workspace_id`, `account_id`, `to_account_id`, `created_by`, `type` (`'income'\|'expense'\|'transfer'\|'sale'\|'purchase'\|'operating_expense'`), `amount` (> 0), `currency_code`, `category_id`, `occurred_at`, `description`, `party_name`, `payment_status` (`'paid'\|'partial'\|'unpaid'`), `visibility` (`'private'\|'workspace'`), `status` (`'confirmed'\|'voided'`), `voided_by`, `voided_at`, `void_reason`, `source` (`'manual'\|'ai'\|'receipt'\|'shopping'`), `client_request_id`, `receipt_id`, `ai_draft_id` | `unique (workspace_id, id)`; `unique (workspace_id, created_by, client_request_id)`; transfer needs 2 different accounts; `payment_status` required for business types, null for home/transfer; void fields consistent |
| 10 | `transaction_payments` | `id` (uuid PK), `workspace_id`, `transaction_id`, `account_id`, `method` (`'cash'\|'card'\|'bank'\|'other'`), `amount` (> 0), `paid_at`, `client_request_id` | Composite FKs to `transactions` & `accounts`; `unique (workspace_id, client_request_id)` |
| 11 | `products` | `id` (uuid PK), `workspace_id`, `name`, `unit` (default `'pcs'`), `current_qty` (>= 0), `reorder_level` (>= 0), `avg_unit_cost` (>= 0), `selling_price` (>= 0), `is_active` | `unique (workspace_id, id)` |
| 12 | `sale_items` | `id` (uuid PK), `workspace_id`, `transaction_id`, `product_id` (nullable), `name`, `quantity` (> 0), `unit`, `unit_price` (>= 0), `unit_cost` (nullable >= 0) | Composite FKs to `transactions` & `products` |
| 13 | `purchase_items` | `id` (uuid PK), `workspace_id`, `transaction_id`, `product_id` (nullable), `name`, `quantity` (> 0), `unit`, `unit_price` (>= 0) | Composite FKs to `transactions` & `products` |
| 14 | `stock_movements` | `id` (uuid PK), `workspace_id`, `product_id`, `movement_type` (`'purchase'\|'sale'\|'adjustment'\|'return'`), `quantity` (signed `<> 0`), `unit_cost` (nullable >= 0), `transaction_id` (nullable), `occurred_at`, `created_by`, `client_request_id` | Composite FKs to `products` & `transactions`; `unique (workspace_id, client_request_id)` |
| 15 | `budgets` | `id` (uuid PK), `workspace_id`, `account_id` (nullable), `category_id`, `period_start` (date), `period_end` (date), `amount` (> 0), `created_by` | `period_end >= period_start`; `unique (workspace_id, category_id, period_start)`; trigger enforces home workspace, home expense category, shared/null account |
| 16 | `grocery_lists` | `id` (uuid PK), `workspace_id`, `name`, `status` (`'active'\|'shopping'\|'completed'\|'archived'`), `created_by`, `assigned_to` | `unique (workspace_id, id)` |
| 17 | `grocery_items` | `id` (uuid PK), `workspace_id`, `list_id`, `name`, `quantity` (> 0), `unit`, `brand`, `note`, `status` (`'needed'\|'purchased'\|'unavailable'\|'substituted'`), `substitute_name`, `estimated_price` (>= 0), `actual_price` (>= 0), `added_by`, `updated_by` | Composite FK to `grocery_lists` (`on delete cascade`) |
| 18 | `shopping_trips` | `id` (uuid PK), `workspace_id`, `list_id`, `shopper_id`, `estimated_total` (>= 0), `actual_total` (>= 0), `payment_account_id`, `receipt_id`, `transaction_id`, `status` (`'in_progress'\|'completed'\|'cancelled'`), `completed_at` | `unique (workspace_id, id)`; composite FKs to `grocery_lists`, `accounts`, `receipts`, `transactions` |
| 19 | `cash_closings` | `id` (uuid PK), `workspace_id`, `account_id`, `closing_date` (date), `opening_cash`, `cash_in` (>= 0), `cash_out` (>= 0), `expected_cash`, `counted_cash` (>= 0), `difference`, `note`, `created_by` | `unique (workspace_id, account_id, closing_date)`; composite FK to `accounts` |
| 20 | `recurring_items` | `id` (uuid PK), `workspace_id`, `title`, `amount` (> 0), `category_id`, `frequency` (`'weekly'\|'monthly'`), `next_due_date` (date), `is_active`, `created_by` | Trigger enforces home workspace & home expense category |
| 21 | `transaction_audit` | `id` (uuid PK), `workspace_id`, `transaction_id`, `changed_by`, `old_data` (jsonb), `new_data` (jsonb), `changed_at` | Composite FK to `transactions` (`on delete cascade`); populated by after-update trigger |

---

## 6. Foreign Keys and Indexes

### Cross-Workspace Integrity
All tenant-scoped child references use composite foreign keys `(workspace_id, x_id)` referencing `(workspace_id, id)` on the parent table (`accounts`, `receipts`, `ai_drafts`, `transactions`, `products`, `grocery_lists`). The only simple foreign keys on tenant tables are `category_id -> categories(id)` (because system categories have `workspace_id is null`, so `validate_transaction`, `validate_budget`, and `validate_recurring_item` triggers enforce category scope) and user UUIDs (`profiles(id)`).

### Key Indexes
- `transactions`: `(workspace_id, occurred_at desc)`, `(workspace_id, account_id)`, `(workspace_id, to_account_id)`, `(category_id)`, `(created_by)`, `(voided_by)`, `(workspace_id, receipt_id)`, `(workspace_id, ai_draft_id)`
- `stock_movements`: `(workspace_id, occurred_at desc)`, `(workspace_id, product_id)`, `(workspace_id, transaction_id)`, `(created_by)`
- `cash_closings`: `(workspace_id, closing_date desc)`, `(workspace_id, account_id)`
- `recurring_items`: `(workspace_id)`, `(workspace_id, next_due_date) where is_active = true`
- `transaction_audit`: `(workspace_id, transaction_id)`, `(changed_at desc)`
- `categories`: partial unique indexes on `(mode, transaction_type, lower(name))` for system rows and `(workspace_id, mode, transaction_type, lower(name))` for workspace rows.

---

## 7. Complete RLS and Database Security Audit

1. **Default Deny**: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` is enabled on all 21 `public` tables.
2. **Zero `anon` Access**: `REVOKE ALL ON TABLE ... FROM public, anon, authenticated` is applied before explicit `authenticated` grants. `anon` has no table or RPC privileges.
3. **Recursion-Free Helpers**: `private.is_member(p_workspace_id)` and `private.has_role(p_workspace_id, p_roles[])` are `SECURITY DEFINER` with `SET search_path = ''`, checking `auth.uid() IS NOT NULL` and `workspace_members.status = 'active'`.
4. **Column-Level Grants**:
   - `profiles`: `UPDATE (display_name, preferred_language)`
   - `categories`: `UPDATE (name, is_active)`
   - `products`: `INSERT (workspace_id, name, unit, reorder_level, selling_price, is_active)`, `UPDATE (name, unit, reorder_level, selling_price, is_active)` — `current_qty` and `avg_unit_cost` are never client-writable.
   - `budgets`: `UPDATE (category_id, account_id, period_start, period_end, amount)`
   - `grocery_lists`: `UPDATE (name, status, assigned_to)`
   - `grocery_items`: `UPDATE (list_id, name, quantity, unit, brand, note, status, substitute_name, estimated_price, actual_price)`
   - `ai_drafts`: `UPDATE (status)` restricted by RLS `USING (status = 'pending') WITH CHECK (status = 'cancelled')`
   - `recurring_items`: `INSERT (workspace_id, title, amount, category_id, frequency, next_due_date, is_active, created_by)`, `UPDATE (title, amount, category_id, frequency, next_due_date, is_active)`

---

## 8. User Authentication and Authorization

- **Auth Method**: Supabase Auth Email/Password.
- **Profile Creation**: Trigger `on_auth_user_created` (`AFTER INSERT ON auth.users`) calls `private.handle_new_user()` to insert a row in `public.profiles`, deriving `display_name` from `raw_user_meta_data.display_name`, `full_name`, email prefix, or `'User'`.
- **Roles**:
  - `owner`: Full workspace control; cannot be changed or removed.
  - `admin`: Manage `member`/`viewer` roles, remove `member`/`viewer`, manage categories, budgets, shared accounts, and void/update shared transactions.
  - `member`: Create records, manage products/grocery lists/recurring items, update/void own transactions.
  - `viewer`: Read-only access to shared workspace data.

---

## 9. Workspace and Membership System

- **Creation**: `create_workspace(p_name, p_type)` atomically creates the workspace, `owner` membership, random 8-character join code, and default accounts:
  - `home`: shared `"Household"` (`household`) + creator's personal `"My Cash"` (`personal`)
  - `business`: shared `"Cash"` (`cash`) + shared `"Bank"` (`bank`)
- **Joining**: `join_workspace(p_code)` adds the caller as `member` (and creates `"My Cash"` in `home` workspaces). Removed members are rejected with `FORBIDDEN`; active members receive `DUPLICATE_REQUEST`.
- **Role & Removal**: `set_member_role` and `remove_member` enforce role hierarchy and rotate `workspace_join_codes.code` on removal so old codes cannot be reused.

---

## 10. All RPC Functions with Parameters, Return Values and Examples

Verified on remote database: **22 `public` RPC functions**. All return `{ ok, data, error }`.

| # | RPC Function | Parameters | Returns (`data`) |
| :--- | :--- | :--- | :--- |
| 1 | `create_workspace` | `(p_name text, p_type text)` | `{ workspace, join_code, accounts }` |
| 2 | `join_workspace` | `(p_code text)` | `{ workspace, membership }` |
| 3 | `set_opening_balance` | `(p_account_id uuid, p_amount numeric)` | `{ account }` |
| 4 | `set_member_role` | `(p_workspace_id uuid, p_user_id uuid, p_role text)` | `{ membership }` |
| 5 | `remove_member` | `(p_workspace_id uuid, p_user_id uuid)` | `{ membership, join_code }` |
| 6 | `create_transaction` | `(p_workspace_id, p_type, p_amount, p_account_id, p_to_account_id, p_category_id, p_occurred_at, p_description, p_visibility, p_client_request_id)` | `{ transaction, duplicate }` |
| 7 | `update_transaction` | `(p_id uuid, p_amount numeric, p_category_id uuid, p_occurred_at timestamptz, p_description text)` | `{ transaction }` |
| 8 | `void_transaction` | `(p_id uuid, p_reason text)` | `{ transaction }` |
| 9 | `confirm_ai_draft` | `(p_draft_id uuid, p_items jsonb)` | `{ draft, transactions, duplicate }` |
| 10 | `get_account_balances` | `(p_workspace_id uuid)` | `{ accounts }` |
| 11 | `get_home_summary` | `(p_workspace_id uuid, p_from date, p_to date)` | `{ period, shared, mine, budgets }` |
| 12 | `complete_shopping_trip` | `(p_list_id, p_items, p_account_id, p_actual_total, p_receipt_id, p_client_request_id)` | `{ trip, transaction, list, duplicate }` |
| 13 | `create_sale` | `(p_workspace_id, p_items, p_amount, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` | `{ transaction, items, payments, duplicate }` |
| 14 | `create_purchase` | `(p_workspace_id, p_items, p_amount, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` | `{ transaction, items, payments, duplicate }` |
| 15 | `create_operating_expense` | `(p_workspace_id, p_amount, p_category_id, p_payments, p_party_name, p_occurred_at, p_description, p_client_request_id)` | `{ transaction, payments, duplicate }` |
| 16 | `add_payment` | `(p_transaction_id uuid, p_account_id uuid, p_method text, p_amount numeric, p_client_request_id text)` | `{ payment, transaction, duplicate }` |
| 17 | `void_business_transaction` | `(p_id uuid, p_reason text)` | `{ transaction }` |
| 18 | `adjust_stock` | `(p_product_id uuid, p_quantity numeric, p_unit_cost numeric, p_client_request_id text)` | `{ product, movement, duplicate }` |
| 19 | `get_business_summary` | `(p_workspace_id uuid, p_from date, p_to date)` | `{ period, revenue, cash_received, digital_received, receivables, payables, purchases, operating_expenses, cogs, gross_profit, operating_profit, data_complete, low_stock }` |
| 20 | `get_cash_closing` | `(p_account_id uuid, p_date date)` | `{ account_id, closing_date, opening_cash, cash_in, cash_out, expected_cash, saved_closing }` |
| 21 | `save_cash_closing` | `(p_account_id uuid, p_date date, p_counted_cash numeric, p_note text)` | `{ cash_closing }` |
| 22 | `find_duplicate_receipt` | `(p_workspace_id uuid, p_file_hash text)` | `{ is_duplicate, existing_receipt }` |

---

## 11. Triggers, Helper Functions and Automation Logic

### Database Triggers
- `on_auth_user_created` (`auth.users` AFTER INSERT): Creates `public.profiles` row.
- `trg_*_updated_at` (all mutable tables BEFORE UPDATE): Sets `updated_at = now()`.
- `trg_transactions_validate` (`transactions` BEFORE INSERT OR UPDATE): Enforces workspace type vs. transaction type, transfer account rules, category scope/mode, and personal account ownership.
- `trg_budgets_validate` (`budgets` BEFORE INSERT OR UPDATE): Enforces `home` workspace, `home` `expense` category, and `account_id` null or shared.
- `trg_recurring_items_validate` (`recurring_items` BEFORE INSERT OR UPDATE): Enforces `home` workspace and `home` `expense` category.
- `trg_grocery_items_set_updated_by` (`grocery_items` BEFORE INSERT OR UPDATE): Automatically sets `updated_by = auth.uid()`.
- `trg_transactions_audit_update` (`transactions` AFTER UPDATE `WHEN (old.created_at IS DISTINCT FROM now())`): Logs `old_data` and `new_data` to `public.transaction_audit` without logging same-statement internal updates during transaction creation.

### Private Schema Helpers
`is_member`, `has_role`, `set_updated_at`, `rpc_ok`, `rpc_error`, `generate_join_code`, `raise_rpc_error`, `parse_rpc_exception`, `insert_transaction`, `require_business_actor`, `apply_transaction_payments`, `compute_cash_closing_figures`, `handle_new_user`, `validate_transaction`, `validate_budget`, `validate_recurring_item`, `set_grocery_item_updated_by`, `audit_transaction_update`.

---

## 12. Home Workspace Business Logic

- Allowed transaction types: `income`, `expense`, `transfer`.
- **Household Contributions**: A `transfer` from a member's `personal` account to a shared account (`household`) with `visibility = 'workspace'`. Never counted as `income` or `expense`; reported separately under `contributions` without exposing the sender's private account balance.
- **Shopping Checkout**: `complete_shopping_trip` updates `grocery_items`, computes `estimated_total`, creates one shared `expense` transaction (`Groceries`, `source = 'shopping'`), inserts `shopping_trips`, and marks the list `completed`.
- **Realtime**: `grocery_lists` and `grocery_items` are published to `supabase_realtime`.

---

## 13. Business Workspace Business Logic

- Allowed transaction types: `sale`, `purchase`, `operating_expense`, `transfer`.
- **Accounts**: Business payments and cash closings require active **shared** accounts.
- **Payment Status**: Automatically derived from `transaction_payments` total vs. `transactions.amount` (`unpaid` = 0, `partial` < amount, `paid` = amount). Payments cannot exceed `amount`.
- **Cash Balance**: Derived from `opening_balance` + `transaction_payments` (`sale` in, `purchase`/`operating_expense` out) +/- `transfers`. Unpaid sales/purchases do not affect cash.

---

## 14. Personal and Shared Accounts

- `personal` accounts (`account_type = 'personal'`, `is_shared = false`, `owner_user_id` required): Visible **only** to `owner_user_id`. Not even the workspace `owner` can view another member's personal account or `private` transactions.
- Shared accounts (`household`, `cash`, `bank`, `other`; `is_shared = true`, `owner_user_id is null`): Visible to all active workspace members. Transfers *from* a shared account require `owner` or `admin`.

---

## 15. Income, Expenses, Sales and Purchases

- **Home**: Created via `create_transaction` or `confirm_ai_draft`. Voided records are never deleted; `void_transaction` sets `status = 'voided'`, `voided_by`, `voided_at`, `void_reason`.
- **Business**: Created via `create_sale`, `create_purchase`, `create_operating_expense`. `sale` and `purchase` are voided via `void_business_transaction` (reverses stock); `operating_expense` is voided via `void_transaction`.

---

## 16. Inventory and Stock Validation

- `products.current_qty` and `products.avg_unit_cost` are **never** client-writable; they are mutated only by `create_sale`, `create_purchase`, `void_business_transaction`, and `adjust_stock`.
- **Locking**: Product rows are locked in `id` order (`ORDER BY id FOR UPDATE`) to prevent deadlocks and race conditions.
- **Negative Stock Prevention**: Sales and purchase-voids fail with `VALIDATION_ERROR` if stock would drop below `0`.
- **Weighted Average Cost**: On `create_purchase` or positive `adjust_stock` with cost, if `avg_unit_cost = 0`, it is set directly to the new unit cost (not averaged with zero); otherwise `round(((current_qty * avg_unit_cost) + (qty * unit_cost)) / new_qty, 2)`.
- **COGS Snapshot**: `sale_items.unit_cost` snapshots `products.avg_unit_cost` at sale time (`null` if `0`).

---

## 17. Cash Closing and Opening Balances

- `set_opening_balance(p_account_id, p_amount)`: Personal account -> owner only; shared account -> `owner`/`admin` only; `p_amount >= 0` (rejects `NaN`).
- `get_cash_closing(p_account_id, p_date)` & `save_cash_closing(p_account_id, p_date, p_counted_cash, p_note)`: Operates on shared `cash` accounts in `business` workspaces. Computes `opening_cash` (prior to `p_date` in `Asia/Karachi`), `cash_in`, `cash_out`, and `expected_cash` on the server, and upserts `difference = counted_cash - expected_cash`.

---

## 18. Payments and Recurring Items

- **Split Payments**: `create_sale`, `create_purchase`, and `create_operating_expense` accept `p_payments` array; `add_payment` adds subsequent payments until `paid`.
- **Recurring Items**: `public.recurring_items` (`weekly` | `monthly`, `next_due_date`) is for **in-app reminders only** in `home` workspaces. It never auto-creates transactions.

---

## 19. Receipt Upload and Storage Security

- **Bucket**: `receipts` (private, `5242880` bytes = 5 MB, MIME types: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`).
- **Path Convention**: `${workspaceId}/${userId}/${filename}`.
- **Storage RLS**: Authenticated users can `INSERT` and `SELECT` only when `(storage.foldername(name))[2] = auth.uid()::text` and `(storage.foldername(name))[1]` matches an active `workspace_members.workspace_id::text`.
- **Duplicate Check**: `find_duplicate_receipt(p_workspace_id, p_file_hash)` warns if the caller already uploaded that hash in the workspace.

---

## 20. Dashboard Summary Calculations

- **Timezone**: All date filters use `(occurred_at AT TIME ZONE 'Asia/Karachi')::date` (and `paid_at` for payments). Voided rows are excluded.
- **`get_home_summary`**: Returns `shared` (`income`, `expenses`, `net`, `category_breakdown`, `contributions`), `mine` (`income`, `expenses`, `net`, `contributions`, `category_breakdown`), and `budgets` (`amount`, `spent` from shared expenses only, `remaining`, `percent`).
- **`get_business_summary`**: Returns `revenue`, `cash_received`, `digital_received`, `receivables`, `payables`, `purchases`, `operating_expenses` (+ `category_breakdown`), `cogs`, `gross_profit`, `operating_profit`, `data_complete`, and `low_stock`. If any confirmed sale in the period has no `sale_items` or any `sale_items` row has `unit_cost is null`, `data_complete = false` and `cogs`, `gross_profit`, `operating_profit` are `null`.

---

## 21. Error Codes and Error Handling

| Code | Meaning |
| :--- | :--- |
| `UNAUTHENTICATED` | Missing or expired JWT (`auth.uid()` is null) |
| `FORBIDDEN` | Insufficient role, non-member, removed member, or accessing another user's private data |
| `NOT_FOUND` | Workspace, account, category, product, draft, or transaction not found |
| `VALIDATION_ERROR` | Invalid input, negative stock, `NaN`, mismatched workspace/category type, expired draft |
| `DUPLICATE_REQUEST` | Already a workspace member (on `join_workspace`) |
| `INTERNAL_ERROR` | Unexpected SQL error (logged server-side via `RAISE LOG`; raw SQL text never exposed) |

---

## 22. Database Types and TypeScript Integration

Generated types live in `docs/database.types.ts` (verified: all 21 tables and 22 RPCs). Regenerate after future schema changes using `--remote`:
```powershell
npx supabase gen types typescript --remote > docs/database.types.ts
```

---

## 23. Frontend Integration Instructions with Practical Code Examples

### Rules for Frontend & AI Agents
- **Read directly**: `workspaces`, `workspace_members`, `workspace_join_codes` (owner/admin), `accounts`, `categories`, `transactions`, `transaction_payments`, `transaction_audit`, `cash_closings`, `sale_items`, `purchase_items`, `stock_movements`, `shopping_trips`.
- **Direct writes allowed (RLS-gated)**:
  - `profiles` (`UPDATE` own `display_name`, `preferred_language`)
  - `categories` (`INSERT`, `UPDATE` by owner/admin)
  - `products` (`INSERT`, `UPDATE` descriptive fields by owner/admin/member)
  - `budgets` (`INSERT`, `UPDATE`, `DELETE` by owner/admin)
  - `grocery_lists`, `grocery_items`, `recurring_items` (`INSERT`, `UPDATE` by owner/admin/member)
  - `receipts` (`INSERT` by creator with `workspace_id/...` path)
  - `ai_drafts` (`INSERT` as `pending` by AI Edge Function/creator; `UPDATE` status to `cancelled` only)
- **Forbidden direct writes**: Never `INSERT`/`UPDATE`/`DELETE` `transactions`, `transaction_payments`, `sale_items`, `purchase_items`, `stock_movements`, `shopping_trips`, `cash_closings`, or `transaction_audit`. Always use RPCs.

### Typed RPC Helper Example
```ts
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../docs/database.types';

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

export type RpcResponse<T> =
  | { ok: true; data: T; error: null }
  | { ok: false; data: null; error: { code: string; message: string } };

export async function callRpc<T>(
  fn: keyof Database['public']['Functions'],
  args: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  const res = data as unknown as RpcResponse<T>;
  if (!res.ok) throw new Error(`${res.error.code}: ${res.error.message}`);
  return res.data;
}
```

### Receipt Upload + AI Draft Confirmation Example
```ts
// 1. Upload receipt to user's own folder
const path = `${workspaceId}/${userId}/${crypto.randomUUID()}.jpg`;
const { error: uploadErr } = await supabase.storage
  .from('receipts')
  .upload(path, file, { contentType: file.type });
if (uploadErr) throw uploadErr;

// 2. Confirm AI draft after user review
const confirmed = await callRpc<{ draft: unknown; transactions: unknown[]; duplicate: boolean }>(
  'confirm_ai_draft',
  {
    p_draft_id: draftId,
    p_items: [
      {
        type: 'expense',
        amount: 450,
        account_id: householdAccountId,
        category_id: groceriesCategoryId,
        description: 'Milk & Bread',
        visibility: 'workspace'
      }
    ]
  }
);
```

---

## 24. Authentication Integration

```ts
// Sign in
const { data, error } = await supabase.auth.signInWithPassword({ email, password });

// Sign up (triggers public.profiles creation)
const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
  email,
  password,
  options: { data: { display_name: 'Maheen' } }
});

// Listen for session changes
supabase.auth.onAuthStateChange((_event, session) => {
  // Update app auth state
});
```

---

## 25. Supabase Client Configuration

- **Environment variables (frontend)**:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Never** import or bundle `service_role` / secret keys in frontend code or commit `.env` values.

---

## 26. Testing Documentation and Actual Test Results

### Test Suites
1. `scripts/seed-and-test.mjs` — Idempotent demo seed + 8 security/business assertions.
2. `scripts/test-extra.mjs` — Isolated temporary-workspace suite + 7 feature/audit assertions.

### User-Provided Test Evidence
- **Security / business tests (`seed-and-test.mjs`)**: **8 PASSED, 0 FAILED**
- **Extra tests (`test-extra.mjs`)**: **7 PASSED, 0 FAILED**
- **Total**: **15 PASSED, 0 FAILED**

> **Important Audit Note (Strict Documentation-Only Mode):** These test scripts were **not** re-executed during this documentation pass. Additionally, `scripts/test-extra.mjs` was updated prior to this documentation pass to fix a test-input bug (`set_opening_balance(bizCash.id, 1000)` before testing `save_cash_closing`), and that updated script has not yet been re-run.

### What These Tests Establish vs. What They Do NOT Establish
- **Established**: End-to-end RLS isolation (private accounts/transactions hidden from co-members, outsider isolation), direct-write rejection on `transactions`, `client_request_id` idempotency, negative-stock rejection, transfer exclusion from home income/expense, `gross_profit = revenue - cogs`, `confirm_ai_draft` idempotency, `cash_closings`, `recurring_items`, `transaction_audit`, `add_payment`, receipt folder isolation, `find_duplicate_receipt`, and `remove_member` join-code rotation.
- **NOT Established**: Load/concurrency stress testing, automated SQL injection fuzzing, storage signed-URL expiry behavior, AI Edge Function runtime behavior (separate repo), or frontend UI/E2E flows.

---

## 27. Production Security Audit

| Severity | Finding | Status / Evidence |
| :--- | :--- | :--- |
| **VERIFIED / PASSED** | All 21 `public` tables have RLS enabled (`rowsecurity = true`) | Verified via read-only `pg_tables` query on `qeudnbkdidaapoubyygs` |
| **VERIFIED / PASSED** | All 22 `public` RPCs deployed and match `docs/database.types.ts` | Verified via read-only `pg_proc` query on `qeudnbkdidaapoubyygs` |
| **VERIFIED / PASSED** | `receipts` storage bucket is private with 5 MB limit and MIME allowlist | Verified via read-only `storage.buckets` query |
| **VERIFIED / PASSED** | `grocery_lists` & `grocery_items` in `supabase_realtime` | Verified via read-only `pg_publication_tables` query |
| **MEDIUM** | `scripts/test-extra.mjs` fix (`set_opening_balance` in test 1) has not been re-run after edit | Run `node --env-file=.env scripts/test-extra.mjs` to confirm |
| **MEDIUM** | Temporary test workspaces created by `test-extra.mjs` remain in DB (`workspaces` has no client delete) | Expected by design; clean up via SQL Editor if desired in dev |
| **LOW** | `categories` table allows `owner`/`admin` direct `INSERT`/`UPDATE`, relying on RLS + unique index | Acceptable; ensure frontend handles unique-name constraint errors |
| **NOT VERIFIED** | Supabase Auth email confirmation & rate-limit settings in Dashboard | Not inspectable via read-only SQL; verify in Supabase Dashboard |

---

## 28. Known Limitations, Risks and Pending Issues

1. **Out of Scope / Not Implemented**: Multi-currency conversion, khata/credit ledger, payment gateway webhooks, barcode scanning, and automated cron creation of recurring transactions (recurring items are reminders only).
2. **AI Edge Function**: Lives in a separate repository/service; must insert into `public.ai_drafts` with `status = 'pending'`.
3. **Workspace Deletion**: Intentionally unsupported for clients to protect financial audit trails.

---

## 29. Developer Responsibilities and Team Handoff

- **Frontend Team (Maheen, Usman, et al.)**: Implement Auth UI, workspace switcher, Home/Business dashboards using `get_home_summary` / `get_business_summary`, receipt uploads to `${workspaceId}/${userId}/${filename}`, and `confirm_ai_draft` review UI. Always pass unique `client_request_id` (`crypto.randomUUID()`) on every write RPC.
- **AI Edge Function Developer**: Only write `pending` rows to `public.ai_drafts`. Never write directly to `transactions`.
- **Backend Maintainer**: Never edit pushed migrations; add new migrations with `npx supabase migration new <name>` and always run `npx supabase db push --dry-run --remote --yes` first.

---

## 30. Step-by-Step Integration Roadmap

1. **Setup**: Configure `.env` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, and copy `docs/database.types.ts` into the frontend repo.
2. **Auth & Onboarding**: Wire `signInWithPassword` / `signUp`, then call `create_workspace` or `join_workspace`.
3. **Accounts & Balances**: Fetch `get_account_balances` and allow `set_opening_balance`.
4. **Home Mode**: Wire `create_transaction`, `update_transaction`, `void_transaction`, `get_home_summary`, `budgets`, `recurring_items`, `grocery_lists`/`grocery_items` (with Realtime), and `complete_shopping_trip`.
5. **Business Mode**: Wire `products` + `adjust_stock`, `create_sale`, `create_purchase`, `create_operating_expense`, `add_payment`, `void_business_transaction`, `get_cash_closing`/`save_cash_closing`, and `get_business_summary`.
6. **Receipts & AI**: Wire `receipts` Storage upload + `find_duplicate_receipt`, and `confirm_ai_draft`.

---

## 31. Final Developer Checklist

- [ ] Using `VITE_SUPABASE_PUBLISHABLE_KEY` only (no `service_role` key in frontend)
- [ ] Passing `crypto.randomUUID()` as `p_client_request_id` on all write RPCs
- [ ] Checking both `error` (transport) and `data.ok` (RPC contract) on every `supabase.rpc()` call
- [ ] Uploading receipts only to `${workspaceId}/${userId}/${filename}`
- [ ] Formatting dates in `Asia/Karachi` (`YYYY-MM-DD`) for summary & cash closing RPCs
- [ ] Never attempting direct `INSERT`/`UPDATE`/`DELETE` on RPC-only tables

---

## 32. Useful Commands and Troubleshooting Guide

```powershell
# Check remote migration status
npx supabase migration list --remote

# Dry-run before pushing any new migration
npx supabase db push --dry-run --remote --yes

# Regenerate TypeScript types from linked remote DB
npx supabase gen types typescript --remote > docs/database.types.ts

# Run demo seed + security tests
node --env-file=.env scripts/seed-and-test.mjs

# Run extra feature tests
node --env-file=.env scripts/test-extra.mjs
```

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `UNAUTHENTICATED` | Missing/expired session | Re-authenticate with `supabase.auth.signInWithPassword` |
| `42501` / RLS violation on direct write | Writing to an RPC-only table or wrong folder path | Use the corresponding RPC, or check `${workspaceId}/${userId}/` path |
| `data_complete: false` in `get_business_summary` | A sale in the period has no `sale_items` or `unit_cost is null` | Ensure products have `avg_unit_cost` before selling with items |

---

## 33. Glossary of Technical Terms

- **RLS (Row-Level Security)**: PostgreSQL row-level access policies enforced automatically per query using `auth.uid()`.
- **RPC (Remote Procedure Call)**: A PostgreSQL function in `public` invoked via `supabase.rpc(name, args)`.
- **SECURITY DEFINER**: A function that executes with the privileges of its owner, allowing safe membership checks without RLS recursion when `search_path = ''` is enforced.
- **Idempotency (`client_request_id`)**: Ensuring retrying the same request returns the original result without creating duplicate rows.
- **COGS (Cost of Goods Sold)**: Sum of `quantity * unit_cost` across `sale_items` for confirmed sales in a period.
- **Weighted Average Cost**: Inventory valuation method recomputing `avg_unit_cost` on purchases and positive costed stock adjustments.
