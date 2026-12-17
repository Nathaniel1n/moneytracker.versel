import assert from 'node:assert/strict';
import test from 'node:test';

import { createMoneyTrackServer } from './app.mjs';
import { openMoneyTrackServerDb } from './db.mjs';

async function startTestServer() {
  const db = openMoneyTrackServerDb(':memory:');
  const server = createMoneyTrackServer(db, { silentLogs: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    db,
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

async function api(baseUrl, path, { method = 'POST', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

test('MoneyTrack local SQL server handles auth, ledger balance, group isolation, and account deletion', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register User A & verify default categories seeded
    const regA = await api(srv.baseUrl, '/api/auth/register', {
      body: {
        email: 'ama@example.com',
        password: 'Password123',
        fullName: 'Ama Mensah',
        preferredCurrency: 'GHS',
      },
    });
    assert.equal(regA.status, 201);
    const tokenA = regA.json.session.access_token;
    const userIdA = regA.json.user.id;

    // 2. Wrong password rejected, valid login succeeds
    const badLogin = await api(srv.baseUrl, '/api/auth/login', {
      body: { email: 'ama@example.com', password: 'WrongPassword1' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await api(srv.baseUrl, '/api/auth/login', {
      body: { email: 'ama@example.com', password: 'Password123' },
    });
    assert.equal(goodLogin.status, 200);
    const activeTokenA = goodLogin.json.session.access_token;

    // Check default categories in SQL
    const catsA = await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: { table: 'categories', action: 'select' },
    });
    assert.equal(catsA.status, 200);
    assert.equal(catsA.json.data.length, 18);
    const foodCat = catsA.json.data.find((c) => c.name === 'Food');
    assert.ok(foodCat);

    // 3. Account + transactions recalculate balance in SQL
    const accRes = await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: {
        table: 'accounts',
        action: 'insert',
        returning: true,
        single: true,
        payload: {
          name: 'Main Wallet',
          account_type: 'cash',
          currency: 'GHS',
          opening_balance_minor: 100000,
        },
      },
    });
    assert.equal(accRes.status, 200);
    const accId = accRes.json.data.id;
    assert.equal(accRes.json.data.current_balance_minor, 100000);

    await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: {
        table: 'transactions',
        action: 'insert',
        returning: true,
        single: true,
        payload: {
          account_id: accId,
          category_id: foodCat.id,
          title: 'Private Lunch',
          transaction_type: 'expense',
          classification: 'standard',
          amount_minor: 25000,
          currency: 'GHS',
          reporting_currency: 'GHS',
          exchange_rate: '1',
          converted_amount_minor: 25000,
          exchange_rate_at: '2026-12-14T12:00:00Z',
          occurred_at: '2026-12-14T12:00:00Z',
        },
      },
    });

    const accAfterTx = await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: {
        table: 'accounts',
        action: 'select',
        single: true,
        filters: [{ type: 'eq', column: 'id', value: accId }],
      },
    });
    assert.equal(accAfterTx.json.data.current_balance_minor, 75000);

    // 4. Register User B & enforce strict isolation
    const regB = await api(srv.baseUrl, '/api/auth/register', {
      body: {
        email: 'kojo@example.com',
        password: 'Password123',
        fullName: 'Kojo Boateng',
        preferredCurrency: 'GHS',
      },
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.json.session.access_token;

    const accountsSeenByB = await api(srv.baseUrl, '/api/query', {
      token: tokenB,
      body: { table: 'accounts', action: 'select' },
    });
    assert.equal(accountsSeenByB.json.data.length, 0);

    const txSeenByB = await api(srv.baseUrl, '/api/query', {
      token: tokenB,
      body: { table: 'transactions', action: 'select' },
    });
    assert.equal(txSeenByB.json.data.length, 0);

    // Cross-user update attempt must fail / modify nothing
    const tamperAcc = await api(srv.baseUrl, '/api/query', {
      token: tokenB,
      body: {
        table: 'accounts',
        action: 'update',
        single: true,
        payload: { name: 'Hacked' },
        filters: [{ type: 'eq', column: 'id', value: accId }],
      },
    });
    assert.equal(tamperAcc.status, 404);

    // 5. Shared Group creation, invitation, shared tx visibility, and private isolation
    const grpRes = await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: {
        table: 'groups',
        action: 'insert',
        returning: true,
        single: true,
        payload: { name: 'Household', currency: 'GHS' },
      },
    });
    assert.equal(grpRes.status, 200);
    const groupId = grpRes.json.data.id;

    const invRes = await api(srv.baseUrl, '/api/rpc/create_group_invitation', {
      token: activeTokenA,
      body: {
        target_group_id: groupId,
        p_invitee_email: 'kojo@example.com',
        p_role: 'member',
        p_expires_in_hours: 24,
      },
    });
    assert.equal(invRes.status, 200);
    const rawInviteToken = invRes.json.data[0].raw_token;

    const acceptRes = await api(srv.baseUrl, '/api/rpc/accept_group_invitation', {
      token: tokenB,
      body: { p_raw_token: rawInviteToken },
    });
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.json.data, groupId);

    // User A posts a shared group expense; User B sees shared expense but NOT User A's private lunch
    await api(srv.baseUrl, '/api/query', {
      token: activeTokenA,
      body: {
        table: 'transactions',
        action: 'insert',
        returning: true,
        single: true,
        payload: {
          account_id: accId,
          group_id: groupId,
          category_id: foodCat.id,
          title: 'Shared Electricity Bill',
          transaction_type: 'expense',
          classification: 'standard',
          amount_minor: 15000,
          currency: 'GHS',
          reporting_currency: 'GHS',
          exchange_rate: '1',
          converted_amount_minor: 15000,
          exchange_rate_at: '2026-12-14T13:00:00Z',
          occurred_at: '2026-12-14T13:00:00Z',
        },
      },
    });

    const groupTxsByB = await api(srv.baseUrl, '/api/rpc/list_group_transactions', {
      token: tokenB,
      body: { target_group_id: groupId },
    });
    assert.equal(groupTxsByB.status, 200);
    assert.equal(groupTxsByB.json.data.length, 1);
    assert.equal(groupTxsByB.json.data[0].title, 'Shared Electricity Bill');

    const privateCheckB = await api(srv.baseUrl, '/api/query', {
      token: tokenB,
      body: {
        table: 'transactions',
        action: 'select',
        filters: [{ type: 'eq', column: 'user_id', value: userIdA }],
      },
    });
    assert.equal(privateCheckB.json.data.length, 1);
    assert.equal(privateCheckB.json.data[0].title, 'Shared Electricity Bill');

    // 6. Account deletion removes user cleanly
    const delB = await api(srv.baseUrl, '/api/rpc/delete_my_account', {
      token: tokenB,
      body: {},
    });
    assert.equal(delB.status, 200);

    const loginDeletedB = await api(srv.baseUrl, '/api/auth/login', {
      body: { email: 'kojo@example.com', password: 'Password123' },
    });
    assert.equal(loginDeletedB.status, 401);

    // Keep tokenA unused check clean
    assert.ok(tokenA);
  } finally {
    await srv.close();
  }
});
