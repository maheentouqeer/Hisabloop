import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD;

if (!SUPABASE_URL || !SUPABASE_KEY || !DEMO_PASSWORD) {
  console.error('Missing required env vars: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, DEMO_PASSWORD');
  process.exit(1);
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function signInOrSignUp(email, displayName) {
  const client = makeClient();
  let { data, error } = await client.auth.signInWithPassword({
    email,
    password: DEMO_PASSWORD
  });

  if (error) {
    const signUpRes = await client.auth.signUp({
      email,
      password: DEMO_PASSWORD,
      options: { data: { display_name: displayName } }
    });
    if (signUpRes.error) {
      throw new Error(`Auth failed for ${email}: ${signUpRes.error.message}`);
    }
    data = signUpRes.data;
    if (!data.session) {
      throw new Error(`Sign-up succeeded for ${email} but no session returned (disable email confirmation for demo).`);
    }
  }

  return { client, user: data.user };
}

async function callRpc(client, fn, params) {
  const { data, error } = await client.rpc(fn, params);
  if (error) {
    throw new Error(`RPC ${fn} transport error: ${error.message}`);
  }
  if (!data || data.ok !== true) {
    throw new Error(`RPC ${fn} returned error: ${JSON.stringify(data?.error ?? data)}`);
  }
  return data.data;
}

async function getOrCreateWorkspace(client, name, type) {
  const { data: existing, error } = await client
    .from('workspaces')
    .select('*')
    .eq('name', name)
    .eq('type', type)
    .limit(1);

  if (error) throw new Error(`Query workspaces failed: ${error.message}`);
  if (existing && existing.length > 0) return existing[0];

  const created = await callRpc(client, 'create_workspace', { p_name: name, p_type: type });
  return created.workspace;
}

function getCurrentMonthRangeKarachi() {
  const now = new Date();
  const karachiParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);

  const year = Number(karachiParts.find((p) => p.type === 'year').value);
  const month = Number(karachiParts.find((p) => p.type === 'month').value);
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`
  };
}

let passed = 0;
let failed = 0;

async function assertTest(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    failed += 1;
  }
}

async function main() {
  console.log('Signing in demo users...');
  const father = await signInOrSignUp('demo.father@example.com', 'Demo Father');
  const mother = await signInOrSignUp('demo.mother@example.com', 'Demo Mother');
  const outsider = await signInOrSignUp('demo.outsider@example.com', 'Demo Outsider');

  // -------------------------------------------------------------------------
  // 1. HOME WORKSPACE
  // -------------------------------------------------------------------------
  const homeWs = await getOrCreateWorkspace(father.client, 'Demo Family Home', 'home');

  const { data: joinCodeRow, error: jcErr } = await father.client
    .from('workspace_join_codes')
    .select('code')
    .eq('workspace_id', homeWs.id)
    .single();
  if (jcErr) throw new Error(`Fetch join code failed: ${jcErr.message}`);

  const joinRes = await mother.client.rpc('join_workspace', { p_code: joinCodeRow.code });
  if (joinRes.error) throw new Error(`join_workspace transport error: ${joinRes.error.message}`);
  if (!joinRes.data?.ok && joinRes.data?.error?.code !== 'DUPLICATE_REQUEST') {
    throw new Error(`join_workspace failed: ${JSON.stringify(joinRes.data?.error)}`);
  }

  // Fetch accounts
  const { data: fatherAccounts, error: faErr } = await father.client
    .from('accounts')
    .select('*')
    .eq('workspace_id', homeWs.id);
  if (faErr) throw new Error(faErr.message);

  const householdAcc = fatherAccounts.find((a) => a.is_shared && a.account_type === 'household');
  const fatherPersonalAcc = fatherAccounts.find((a) => a.account_type === 'personal' && a.owner_user_id === father.user.id);

  const { data: motherAccounts, error: maErr } = await mother.client
    .from('accounts')
    .select('*')
    .eq('workspace_id', homeWs.id);
  if (maErr) throw new Error(maErr.message);

  const motherPersonalAcc = motherAccounts.find((a) => a.account_type === 'personal' && a.owner_user_id === mother.user.id);

  // Opening balances
  await callRpc(father.client, 'set_opening_balance', { p_account_id: householdAcc.id, p_amount: 10000 });
  await callRpc(father.client, 'set_opening_balance', { p_account_id: fatherPersonalAcc.id, p_amount: 25000 });
  await callRpc(mother.client, 'set_opening_balance', { p_account_id: motherPersonalAcc.id, p_amount: 15000 });

  // Categories
  const { data: categories, error: catErr } = await father.client
    .from('categories')
    .select('*')
    .is('workspace_id', null);
  if (catErr) throw new Error(catErr.message);

  const catBy = (mode, txType, name) =>
    categories.find((c) => c.mode === mode && c.transaction_type === txType && c.name === name)?.id;

  const salaryCat = catBy('home', 'income', 'Salary');
  const groceriesCat = catBy('home', 'expense', 'Groceries');
  const utilitiesCat = catBy('home', 'expense', 'Utilities');
  const fuelCat = catBy('home', 'expense', 'Fuel');

  // Incomes (personal)
  await callRpc(father.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'income',
    p_amount: 80000,
    p_account_id: fatherPersonalAcc.id,
    p_to_account_id: null,
    p_category_id: salaryCat,
    p_occurred_at: null,
    p_description: 'Father monthly salary',
    p_visibility: 'private',
    p_client_request_id: 'seed-home-father-salary'
  });

  await callRpc(mother.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'income',
    p_amount: 50000,
    p_account_id: motherPersonalAcc.id,
    p_to_account_id: null,
    p_category_id: salaryCat,
    p_occurred_at: null,
    p_description: 'Mother monthly salary',
    p_visibility: 'private',
    p_client_request_id: 'seed-home-mother-salary'
  });

  // Private expense for father (used in privacy assertion)
  await callRpc(father.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'expense',
    p_amount: 1200,
    p_account_id: fatherPersonalAcc.id,
    p_to_account_id: null,
    p_category_id: fuelCat,
    p_occurred_at: null,
    p_description: 'Father private fuel',
    p_visibility: 'private',
    p_client_request_id: 'seed-home-father-private-fuel'
  });

  // Contributions from both (transfer personal -> household)
  await callRpc(father.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'transfer',
    p_amount: 30000,
    p_account_id: fatherPersonalAcc.id,
    p_to_account_id: householdAcc.id,
    p_category_id: null,
    p_occurred_at: null,
    p_description: 'Father household contribution',
    p_visibility: 'workspace',
    p_client_request_id: 'seed-home-father-contrib'
  });

  await callRpc(mother.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'transfer',
    p_amount: 20000,
    p_account_id: motherPersonalAcc.id,
    p_to_account_id: householdAcc.id,
    p_category_id: null,
    p_occurred_at: null,
    p_description: 'Mother household contribution',
    p_visibility: 'workspace',
    p_client_request_id: 'seed-home-mother-contrib'
  });

  // Household expenses
  await callRpc(father.client, 'create_transaction', {
    p_workspace_id: homeWs.id,
    p_type: 'expense',
    p_amount: 4500,
    p_account_id: householdAcc.id,
    p_to_account_id: null,
    p_category_id: utilitiesCat,
    p_occurred_at: null,
    p_description: 'Electricity bill',
    p_visibility: 'workspace',
    p_client_request_id: 'seed-home-utilities-1'
  });

  // 3 budgets for current month
  const { from: monthStart, to: monthEnd } = getCurrentMonthRangeKarachi();
  const budgetSpecs = [
    { category_id: groceriesCat, amount: 25000 },
    { category_id: utilitiesCat, amount: 12000 },
    { category_id: fuelCat, amount: 8000 }
  ];

  for (const b of budgetSpecs) {
    const { data: existingBudget } = await father.client
      .from('budgets')
      .select('id')
      .eq('workspace_id', homeWs.id)
      .eq('category_id', b.category_id)
      .eq('period_start', monthStart)
      .limit(1);

    if (!existingBudget || existingBudget.length === 0) {
      const { error: bErr } = await father.client.from('budgets').insert({
        workspace_id: homeWs.id,
        account_id: null,
        category_id: b.category_id,
        period_start: monthStart,
        period_end: monthEnd,
        amount: b.amount,
        created_by: father.user.id
      });
      if (bErr) throw new Error(`Budget insert failed: ${bErr.message}`);
    }
  }

  // Grocery list 1: 6 items completed through complete_shopping_trip
  let { data: list1Rows } = await father.client
    .from('grocery_lists')
    .select('*')
    .eq('workspace_id', homeWs.id)
    .eq('name', 'Weekly Groceries')
    .limit(1);

  let list1 = list1Rows?.[0];
  if (!list1) {
    const { data: insertedList, error: lErr } = await father.client
      .from('grocery_lists')
      .insert({
        workspace_id: homeWs.id,
        name: 'Weekly Groceries',
        status: 'active',
        created_by: father.user.id,
        assigned_to: mother.user.id
      })
      .select('*')
      .single();
    if (lErr) throw new Error(`Grocery list 1 insert failed: ${lErr.message}`);
    list1 = insertedList;

    const itemsToInsert = [
      { name: 'Milk', quantity: 2, unit: 'ltr', estimated_price: 220 },
      { name: 'Bread', quantity: 1, unit: 'pcs', estimated_price: 150 },
      { name: 'Eggs', quantity: 1, unit: 'dozen', estimated_price: 360 },
      { name: 'Rice', quantity: 5, unit: 'kg', estimated_price: 350 },
      { name: 'Tomatoes', quantity: 2, unit: 'kg', estimated_price: 180 },
      { name: 'Tea', quantity: 1, unit: 'pack', estimated_price: 650 }
    ].map((it) => ({
      workspace_id: homeWs.id,
      list_id: list1.id,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      estimated_price: it.estimated_price,
      added_by: father.user.id,
      updated_by: father.user.id
    }));

    const { error: giErr } = await father.client.from('grocery_items').insert(itemsToInsert);
    if (giErr) throw new Error(`Grocery items insert failed: ${giErr.message}`);
  }

  const { data: list1Items } = await father.client
    .from('grocery_items')
    .select('*')
    .eq('workspace_id', homeWs.id)
    .eq('list_id', list1.id);

  if (list1.status !== 'completed') {
    const checkoutItems = list1Items.map((it) => ({
      item_id: it.id,
      status: 'purchased',
      actual_price: it.estimated_price ?? 100
    }));
    await callRpc(mother.client, 'complete_shopping_trip', {
      p_list_id: list1.id,
      p_items: checkoutItems,
      p_account_id: householdAcc.id,
      p_actual_total: 3500,
      p_receipt_id: null,
      p_client_request_id: 'seed-home-shopping-trip-1'
    });
  }

  // Grocery list 2: active
  const { data: list2Rows } = await father.client
    .from('grocery_lists')
    .select('*')
    .eq('workspace_id', homeWs.id)
    .eq('name', 'Weekend Party List')
    .limit(1);

  if (!list2Rows || list2Rows.length === 0) {
    const { data: list2, error: l2Err } = await father.client
      .from('grocery_lists')
      .insert({
        workspace_id: homeWs.id,
        name: 'Weekend Party List',
        status: 'active',
        created_by: father.user.id,
        assigned_to: father.user.id
      })
      .select('*')
      .single();
    if (l2Err) throw new Error(`Grocery list 2 insert failed: ${l2Err.message}`);

    await father.client.from('grocery_items').insert([
      {
        workspace_id: homeWs.id,
        list_id: list2.id,
        name: 'Juice',
        quantity: 3,
        unit: 'ltr',
        estimated_price: 300,
        added_by: father.user.id,
        updated_by: father.user.id
      }
    ]);
  }

  // AI draft test
  let { data: draftRows } = await father.client
    .from('ai_drafts')
    .select('*')
    .eq('workspace_id', homeWs.id)
    .eq('raw_text', 'Seed demo AI draft: Coffee 450')
    .limit(1);

  let draft = draftRows?.[0];
  if (!draft) {
    const { data: newDraft, error: dErr } = await father.client
      .from('ai_drafts')
      .insert({
        workspace_id: homeWs.id,
        created_by: father.user.id,
        input_type: 'text',
        raw_text: 'Seed demo AI draft: Coffee 450',
        parsed_payload: { amount: 450, category: 'Groceries' },
        status: 'pending'
      })
      .select('*')
      .single();
    if (dErr) throw new Error(`AI draft insert failed: ${dErr.message}`);
    draft = newDraft;
  }

  const aiItems = [
    {
      type: 'expense',
      amount: 450,
      account_id: householdAcc.id,
      category_id: groceriesCat,
      description: 'AI draft coffee'
    }
  ];
  const confirm1 = await callRpc(father.client, 'confirm_ai_draft', {
    p_draft_id: draft.id,
    p_items: aiItems
  });
  const confirm2 = await callRpc(father.client, 'confirm_ai_draft', {
    p_draft_id: draft.id,
    p_items: aiItems
  });

  // -------------------------------------------------------------------------
  // 2. BUSINESS WORKSPACE
  // -------------------------------------------------------------------------
  const bizWs = await getOrCreateWorkspace(father.client, 'Demo Kiryana Store', 'business');

  const { data: bizAccounts, error: baErr } = await father.client
    .from('accounts')
    .select('*')
    .eq('workspace_id', bizWs.id);
  if (baErr) throw new Error(baErr.message);

  const bizCash = bizAccounts.find((a) => a.account_type === 'cash');
  const bizBank = bizAccounts.find((a) => a.account_type === 'bank');

  await callRpc(father.client, 'set_opening_balance', { p_account_id: bizCash.id, p_amount: 20000 });
  await callRpc(father.client, 'set_opening_balance', { p_account_id: bizBank.id, p_amount: 100000 });

  // 5 products with opening stock and cost
  const productSpecs = [
    { name: 'Sugar 1kg', unit: 'kg', selling_price: 160, qty: 50, cost: 130 },
    { name: 'Flour 10kg', unit: 'bag', selling_price: 1400, qty: 20, cost: 1200 },
    { name: 'Cooking Oil 1L', unit: 'ltr', selling_price: 550, qty: 30, cost: 480 },
    { name: 'Tea Pack 200g', unit: 'pack', selling_price: 420, qty: 25, cost: 350 },
    { name: 'Soap Bar', unit: 'pcs', selling_price: 90, qty: 40, cost: 65 }
  ];

  const { data: existingProducts } = await father.client
    .from('products')
    .select('*')
    .eq('workspace_id', bizWs.id);

  const productsByName = new Map((existingProducts ?? []).map((p) => [p.name, p]));

  for (const spec of productSpecs) {
    let prod = productsByName.get(spec.name);
    if (!prod) {
      const { data: insertedProd, error: pErr } = await father.client
        .from('products')
        .insert({
          workspace_id: bizWs.id,
          name: spec.name,
          unit: spec.unit,
          reorder_level: 5,
          selling_price: spec.selling_price,
          is_active: true
        })
        .select('*')
        .single();
      if (pErr) throw new Error(`Product insert failed (${spec.name}): ${pErr.message}`);
      prod = insertedProd;
      productsByName.set(spec.name, prod);
    }

    await callRpc(father.client, 'adjust_stock', {
      p_product_id: prod.id,
      p_quantity: spec.qty,
      p_unit_cost: spec.cost,
      p_client_request_id: `seed-biz-open-stock-${spec.name.toLowerCase().replace(/\s+/g, '-')}`
    });
  }

  const sugar = productsByName.get('Sugar 1kg');
  const flour = productsByName.get('Flour 10kg');
  const oil = productsByName.get('Cooking Oil 1L');
  const tea = productsByName.get('Tea Pack 200g');
  const soap = productsByName.get('Soap Bar');

  // 1 purchase
  await callRpc(father.client, 'create_purchase', {
    p_workspace_id: bizWs.id,
    p_items: [
      { product_id: sugar.id, quantity: 20, unit_price: 135 },
      { product_id: soap.id, quantity: 10, unit_price: 70 }
    ],
    p_amount: null,
    p_payments: [{ account_id: bizBank.id, method: 'bank', amount: 3400 }],
    p_party_name: 'Al-Rehman Wholesalers',
    p_occurred_at: null,
    p_description: 'Restock sugar and soap',
    p_client_request_id: 'seed-biz-purchase-1'
  });

  // 3 itemized sales (one partial)
  await callRpc(father.client, 'create_sale', {
    p_workspace_id: bizWs.id,
    p_items: [
      { product_id: sugar.id, quantity: 5, unit_price: 160 },
      { product_id: oil.id, quantity: 2, unit_price: 550 }
    ],
    p_amount: null,
    p_payments: [{ account_id: bizCash.id, method: 'cash', amount: 1900 }],
    p_party_name: 'Walk-in Customer',
    p_occurred_at: null,
    p_description: 'Cash sale 1',
    p_client_request_id: 'seed-biz-sale-1'
  });

  await callRpc(father.client, 'create_sale', {
    p_workspace_id: bizWs.id,
    p_items: [
      { product_id: flour.id, quantity: 2, unit_price: 1400 },
      { product_id: tea.id, quantity: 3, unit_price: 420 }
    ],
    p_amount: null,
    p_payments: [{ account_id: bizCash.id, method: 'cash', amount: 2000 }],
    p_party_name: 'Bilal',
    p_occurred_at: null,
    p_description: 'Partial payment sale 2',
    p_client_request_id: 'seed-biz-sale-2'
  });

  await callRpc(father.client, 'create_sale', {
    p_workspace_id: bizWs.id,
    p_items: [{ product_id: soap.id, quantity: 4, unit_price: 90 }],
    p_amount: null,
    p_payments: [{ account_id: bizBank.id, method: 'bank', amount: 360 }],
    p_party_name: 'Walk-in Customer',
    p_occurred_at: null,
    p_description: 'Bank transfer sale 3',
    p_client_request_id: 'seed-biz-sale-3'
  });

  // 2 operating expenses
  const rentOpexCat = catBy('business', 'operating_expense', 'Rent');
  const elecOpexCat = catBy('business', 'operating_expense', 'Electricity');

  await callRpc(father.client, 'create_operating_expense', {
    p_workspace_id: bizWs.id,
    p_amount: 15000,
    p_category_id: rentOpexCat,
    p_payments: [{ account_id: bizBank.id, method: 'bank', amount: 15000 }],
    p_party_name: 'Shop Landlord',
    p_occurred_at: null,
    p_description: 'Monthly shop rent',
    p_client_request_id: 'seed-biz-opex-1'
  });

  await callRpc(father.client, 'create_operating_expense', {
    p_workspace_id: bizWs.id,
    p_amount: 3200,
    p_category_id: elecOpexCat,
    p_payments: [{ account_id: bizCash.id, method: 'cash', amount: 3200 }],
    p_party_name: 'LESCO',
    p_occurred_at: null,
    p_description: 'Shop electricity bill',
    p_client_request_id: 'seed-biz-opex-2'
  });

  // -------------------------------------------------------------------------
  // 3. ASSERTIONS
  // -------------------------------------------------------------------------
  console.log('\nRunning assertions...');

  await assertTest('confirm_ai_draft is idempotent (second call returns duplicate=true)', async () => {
    if (confirm2.duplicate !== true) {
      throw new Error(`Expected duplicate=true, got ${JSON.stringify(confirm2)}`);
    }
    if (confirm1.transactions.length !== confirm2.transactions.length) {
      throw new Error('Transaction count changed on duplicate confirm_ai_draft');
    }
  });

  await assertTest("mother cannot see father's private account or private transactions", async () => {
    const { data: mAccs, error: e1 } = await mother.client
      .from('accounts')
      .select('id')
      .eq('id', fatherPersonalAcc.id);
    if (e1) throw e1;
    if (mAccs.length > 0) throw new Error('Mother saw father personal account');

    const { data: mTxs, error: e2 } = await mother.client
      .from('transactions')
      .select('id')
      .eq('workspace_id', homeWs.id)
      .eq('visibility', 'private')
      .eq('created_by', father.user.id);
    if (e2) throw e2;
    if (mTxs.length > 0) throw new Error('Mother saw father private transactions');
  });

  await assertTest('outsider gets nothing from either workspace', async () => {
    const { data: ws } = await outsider.client
      .from('workspaces')
      .select('id')
      .in('id', [homeWs.id, bizWs.id]);
    if (ws && ws.length > 0) throw new Error('Outsider saw workspaces');

    const { data: txs } = await outsider.client
      .from('transactions')
      .select('id')
      .in('workspace_id', [homeWs.id, bizWs.id]);
    if (txs && txs.length > 0) throw new Error('Outsider saw transactions');
  });

  await assertTest('direct client insert into transactions is rejected', async () => {
    const { error } = await father.client.from('transactions').insert({
      workspace_id: homeWs.id,
      account_id: householdAcc.id,
      created_by: father.user.id,
      type: 'expense',
      amount: 100,
      category_id: groceriesCat,
      client_request_id: 'direct-insert-should-fail'
    });
    if (!error) throw new Error('Direct insert into transactions unexpectedly succeeded');
  });

  await assertTest('same client_request_id twice creates one row', async () => {
    const reqId = 'test-idempotency-tx-1';
    const r1 = await callRpc(father.client, 'create_transaction', {
      p_workspace_id: homeWs.id,
      p_type: 'expense',
      p_amount: 250,
      p_account_id: householdAcc.id,
      p_to_account_id: null,
      p_category_id: groceriesCat,
      p_occurred_at: null,
      p_description: 'Idempotency test',
      p_visibility: 'workspace',
      p_client_request_id: reqId
    });
    const r2 = await callRpc(father.client, 'create_transaction', {
      p_workspace_id: homeWs.id,
      p_type: 'expense',
      p_amount: 250,
      p_account_id: householdAcc.id,
      p_to_account_id: null,
      p_category_id: groceriesCat,
      p_occurred_at: null,
      p_description: 'Idempotency test',
      p_visibility: 'workspace',
      p_client_request_id: reqId
    });
    if (r2.duplicate !== true || r1.transaction.id !== r2.transaction.id) {
      throw new Error(`Expected duplicate=true with same id, got r1=${r1.transaction.id}, r2=${r2.transaction.id}, dup=${r2.duplicate}`);
    }
  });

  await assertTest('selling more than stock fails and changes nothing', async () => {
    const { data: beforeProd } = await father.client
      .from('products')
      .select('current_qty')
      .eq('id', flour.id)
      .single();

    const failRes = await father.client.rpc('create_sale', {
      p_workspace_id: bizWs.id,
      p_items: [{ product_id: flour.id, quantity: Number(beforeProd.current_qty) + 100, unit_price: 1400 }],
      p_amount: null,
      p_payments: [],
      p_party_name: 'Oversell Test',
      p_occurred_at: null,
      p_description: 'Should fail',
      p_client_request_id: `oversell-test-${Date.now()}`
    });

    if (failRes.data?.ok !== false) {
      throw new Error(`Expected oversell to fail, got: ${JSON.stringify(failRes.data)}`);
    }

    const { data: afterProd } = await father.client
      .from('products')
      .select('current_qty')
      .eq('id', flour.id)
      .single();

    if (Number(beforeProd.current_qty) !== Number(afterProd.current_qty)) {
      throw new Error(`Stock changed after failed sale: before=${beforeProd.current_qty}, after=${afterProd.current_qty}`);
    }
  });

  await assertTest('home summary excludes transfers from income and expense', async () => {
    const summary = await callRpc(father.client, 'get_home_summary', {
      p_workspace_id: homeWs.id,
      p_from: monthStart,
      p_to: monthEnd
    });
    // Shared income is 0 (contributions of 30000 + 20000 are transfers, not income)
    if (Number(summary.shared.income) !== 0) {
      throw new Error(`Expected shared.income=0 (transfers excluded), got ${summary.shared.income}`);
    }
    const contribTotal = summary.shared.contributions.reduce((acc, c) => acc + Number(c.amount), 0);
    if (contribTotal !== 50000) {
      throw new Error(`Expected contributions total=50000, got ${contribTotal}`);
    }
    // Shared expenses: 4500 (utilities) + 3500 (shopping) + 450 (AI draft) + 250 (idempotency test) = 8700
    if (Number(summary.shared.expenses) !== 8700) {
      throw new Error(`Expected shared.expenses=8700, got ${summary.shared.expenses}`);
    }
  });

  await assertTest('business summary gross_profit equals revenue minus cogs', async () => {
    const bizSummary = await callRpc(father.client, 'get_business_summary', {
      p_workspace_id: bizWs.id,
      p_from: monthStart,
      p_to: monthEnd
    });
    if (bizSummary.data_complete !== true) {
      throw new Error(`Expected data_complete=true, got ${bizSummary.data_complete}`);
    }
    const expectedGross = Number((Number(bizSummary.revenue) - Number(bizSummary.cogs)).toFixed(2));
    if (Number(bizSummary.gross_profit) !== expectedGross) {
      throw new Error(`gross_profit (${bizSummary.gross_profit}) !== revenue (${bizSummary.revenue}) - cogs (${bizSummary.cogs})`);
    }
  });

  console.log(`\nDone. Passed: ${passed}, Failed: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
