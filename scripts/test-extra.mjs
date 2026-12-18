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
    const res = await client.auth.signUp({
      email,
      password: DEMO_PASSWORD,
      options: { data: { display_name: displayName } }
    });
    if (res.error) throw new Error(`Auth failed for ${email}: ${res.error.message}`);
    data = res.data;
    if (!data.session) throw new Error(`No session returned for ${email}`);
  }
  return { client, user: data.user };
}

async function callRpc(client, fn, params) {
  const { data, error } = await client.rpc(fn, params);
  if (error) throw new Error(`RPC ${fn} transport error: ${error.message}`);
  if (!data || data.ok !== true) throw new Error(`RPC ${fn} error: ${JSON.stringify(data?.error ?? data)}`);
  return data.data;
}

function todayKarachi() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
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
  const outsider = await signInOrSignUp('demo.outsider@example.com', 'Demo Outsider');
  const mother = await signInOrSignUp('demo.mother@example.com', 'Demo Mother');

  const runId = Date.now();
  const homeCreated = await callRpc(outsider.client, 'create_workspace', {
    p_name: `Extra Test Home ${runId}`,
    p_type: 'home'
  });
  const homeWs = homeCreated.workspace;
  const householdAcc = homeCreated.accounts.find((a) => a.is_shared && a.account_type === 'household');

  const bizCreated = await callRpc(outsider.client, 'create_workspace', {
    p_name: `Extra Test Business ${runId}`,
    p_type: 'business'
  });
  const bizWs = bizCreated.workspace;
  const bizCash = bizCreated.accounts.find((a) => a.account_type === 'cash');

  const { data: categories } = await outsider.client.from('categories').select('*').is('workspace_id', null);
  const groceriesCat = categories.find((c) => c.mode === 'home' && c.transaction_type === 'expense' && c.name === 'Groceries')?.id;
  const utilitiesCat = categories.find((c) => c.mode === 'home' && c.transaction_type === 'expense' && c.name === 'Utilities')?.id;

  const today = todayKarachi();
  let motherJoinedHome = false;
  let motherRemovedInTest = false;

  try {
    // Join mother to temporary home workspace
    await callRpc(mother.client, 'join_workspace', { p_code: homeCreated.join_code });
    motherJoinedHome = true;

    // 1. Cash closing
    await assertTest('get_cash_closing and save_cash_closing', async () => {
      await callRpc(outsider.client, 'set_opening_balance', {
        p_account_id: bizCash.id,
        p_amount: 1000
      });
      const live = await callRpc(outsider.client, 'get_cash_closing', {
        p_account_id: bizCash.id,
        p_date: today
      });
      const counted = Number(live.expected_cash) - 50;
      const saved = await callRpc(outsider.client, 'save_cash_closing', {
        p_account_id: bizCash.id,
        p_date: today,
        p_counted_cash: counted,
        p_note: 'Extra test closing'
      });
      if (Number(saved.cash_closing.difference) !== -50) {
        throw new Error(`Expected difference=-50, got ${saved.cash_closing.difference}`);
      }
    });

    // 2. Recurring items
    await assertTest('recurring_items insert and update', async () => {
      const { data: item, error } = await outsider.client
        .from('recurring_items')
        .insert({
          workspace_id: homeWs.id,
          title: 'Internet Bill',
          amount: 3500,
          category_id: utilitiesCat,
          frequency: 'monthly',
          next_due_date: today,
          created_by: outsider.user.id
        })
        .select('*')
        .single();
      if (error) throw error;

      const { error: uErr } = await outsider.client
        .from('recurring_items')
        .update({ amount: 3600 })
        .eq('id', item.id);
      if (uErr) throw uErr;
    });

    // 3. update_transaction, void_transaction, transaction_audit
    await assertTest('update_transaction, void_transaction, and transaction_audit', async () => {
      const created = await callRpc(outsider.client, 'create_transaction', {
        p_workspace_id: homeWs.id,
        p_type: 'expense',
        p_amount: 100,
        p_account_id: householdAcc.id,
        p_to_account_id: null,
        p_category_id: groceriesCat,
        p_occurred_at: null,
        p_description: 'Audit test initial',
        p_visibility: 'workspace',
        p_client_request_id: `extra-audit-tx-${runId}`
      });
      const txId = created.transaction.id;

      await callRpc(outsider.client, 'update_transaction', {
        p_id: txId,
        p_amount: 150,
        p_category_id: groceriesCat,
        p_occurred_at: null,
        p_description: 'Audit test updated'
      });

      await callRpc(outsider.client, 'void_transaction', {
        p_id: txId,
        p_reason: 'Extra test cleanup'
      });

      const { data: audits, error: aErr } = await outsider.client
        .from('transaction_audit')
        .select('*')
        .eq('transaction_id', txId);
      if (aErr) throw aErr;
      if (!audits || audits.length < 2) {
        throw new Error(`Expected >= 2 audit rows, got ${audits?.length}`);
      }
    });

    // 4. add_payment on partial sale
    await assertTest('add_payment on a business sale', async () => {
      const sale = await callRpc(outsider.client, 'create_sale', {
        p_workspace_id: bizWs.id,
        p_items: null,
        p_amount: 500,
        p_payments: [{ account_id: bizCash.id, method: 'cash', amount: 200 }],
        p_party_name: 'Extra Test Buyer',
        p_occurred_at: null,
        p_description: 'Partial sale for add_payment',
        p_client_request_id: `extra-sale-${runId}`
      });

      const paid = await callRpc(outsider.client, 'add_payment', {
        p_transaction_id: sale.transaction.id,
        p_account_id: bizCash.id,
        p_method: 'cash',
        p_amount: 300,
        p_client_request_id: `extra-pay-${runId}`
      });
      if (paid.transaction.payment_status !== 'paid') {
        throw new Error(`Expected payment_status=paid, got ${paid.transaction.payment_status}`);
      }
    });

    // 5. Receipt storage & find_duplicate_receipt
    await assertTest('receipt upload allowed in own folder, rejected in other user folder, duplicate hash detected', async () => {
      const content = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
      const ownPath = `${homeWs.id}/${outsider.user.id}/test-receipt.pdf`;
      const otherPath = `${homeWs.id}/${mother.user.id}/forbidden-receipt.pdf`;

      const upOwn = await outsider.client.storage
        .from('receipts')
        .upload(ownPath, content, { contentType: 'application/pdf', upsert: true });
      if (upOwn.error) throw new Error(`Own folder upload failed: ${upOwn.error.message}`);

      const upOther = await outsider.client.storage
        .from('receipts')
        .upload(otherPath, content, { contentType: 'application/pdf', upsert: true });
      if (!upOther.error) {
        throw new Error('Upload to another user folder unexpectedly succeeded');
      }

      const hash = `extra-test-sha256-${runId}`;
      const { error: rErr } = await outsider.client.from('receipts').insert({
        workspace_id: homeWs.id,
        uploaded_by: outsider.user.id,
        storage_path: ownPath,
        file_hash: hash
      });
      if (rErr) throw rErr;

      const dupCheck = await callRpc(outsider.client, 'find_duplicate_receipt', {
        p_workspace_id: homeWs.id,
        p_file_hash: hash
      });
      if (dupCheck.is_duplicate !== true) {
        throw new Error(`Expected is_duplicate=true, got ${JSON.stringify(dupCheck)}`);
      }
    });

    // 6. get_home_summary includes net
    await assertTest('get_home_summary includes net in shared and mine', async () => {
      const summary = await callRpc(outsider.client, 'get_home_summary', {
        p_workspace_id: homeWs.id,
        p_from: today,
        p_to: today
      });
      if (typeof summary.shared.net === 'undefined' || typeof summary.mine.net === 'undefined') {
        throw new Error(`Missing net in get_home_summary: ${JSON.stringify(summary)}`);
      }
    });

    // 7. Member role & remove_member + join code rotation
    await assertTest('set_member_role and remove_member rotate join code', async () => {
      const roleRes = await callRpc(outsider.client, 'set_member_role', {
        p_workspace_id: homeWs.id,
        p_user_id: mother.user.id,
        p_role: 'viewer'
      });
      if (roleRes.membership.role !== 'viewer') {
        throw new Error(`Expected role=viewer, got ${roleRes.membership.role}`);
      }

      const remRes = await callRpc(outsider.client, 'remove_member', {
        p_workspace_id: homeWs.id,
        p_user_id: mother.user.id
      });
      motherRemovedInTest = true;
      if (remRes.membership.status !== 'removed' || remRes.join_code === homeCreated.join_code) {
        throw new Error(`Expected removed status and rotated join_code, got ${JSON.stringify(remRes)}`);
      }
    });
  } finally {
    if (motherJoinedHome && !motherRemovedInTest) {
      await outsider.client.rpc('remove_member', {
        p_workspace_id: homeWs.id,
        p_user_id: mother.user.id
      });
    }
  }

  console.log(`\nDone. Passed: ${passed}, Failed: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
