import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { createOrdersRouter } from '../src/routes/orders.routes.js';

function authenticatedAs(userId) {
  return (req, _res, next) => {
    req.user = { id: userId };
    next();
  };
}

async function createTestServer(pool, requireAuth = authenticatedAs('customer-123')) {
  const app = express();
  app.use(express.json());
  app.use('/api/orders', createOrdersRouter({ pool, requireAuth }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/orders`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
      server.closeAllConnections();
    }),
  };
}

test('GET /api/orders only returns orders belonging to the authenticated customer', async (t) => {
  let query;
  const pool = {
    async execute(sql, params) {
      query = { sql, params };
      return [[{
        id: 9,
        order_number: 'FML-2026-0009',
        status: 'washing',
        shop_name: 'Fresh Fold',
        submitted_at: '2026-12-01T09:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
      }], []];
    },
  };
  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data.orders, [{
    id: '9',
    orderNumber: 'FML-2026-0009',
    status: 'washing',
    shopName: 'Fresh Fold',
    submittedAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  }]);
  assert.match(query.sql, /WHERE o\.customer_id = \?/);
  assert.deepEqual(query.params, ['customer-123']);
});

test('shop owners can register customer orders as pending', async (t) => {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('s.owner_user_id')) {
        return [[{
          id: 7,
          owner_user_id: 'owner-123',
          account_role: 'customer',
          is_admin: 0,
        }], []];
      }
      if (sql.includes('FROM users')) return [[{ id: params[0] }], []];
      if (sql.includes('INSERT INTO laundry_orders')) {
        return [{ insertId: '9', affectedRows: 1 }, []];
      }
      if (sql.includes('SELECT o.id, o.order_number')) {
        return [[{
          id: '9',
          order_number: 'FML-2026-0009',
          status: 'pending',
          shop_name: 'Fresh Fold',
          submitted_at: '2026-12-01T09:00:00.000Z',
          updated_at: '2026-12-01T09:00:00.000Z',
        }], []];
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };
  const server = await createTestServer(pool, authenticatedAs('owner-123'));
  t.after(() => server.close());

  const response = await fetch(server.baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopId: 7,
      customerId: 'f4f1a92a-32a1-4ad7-89fb-e8f508694e43',
      orderNumber: ' FML-2026-0009 ',
    }),
  });
  const data = await response.json();

  assert.equal(response.status, 201);
  assert.equal(data.order.status, 'pending');
  assert.deepEqual(calls[2].params, [
    'FML-2026-0009',
    'f4f1a92a-32a1-4ad7-89fb-e8f508694e43',
    7,
  ]);
});

test('shop owners can update an order status and customers cannot', async (t) => {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('owner_user_id')) {
        return [[{
          id: 9,
          owner_user_id: 'owner-123',
          account_role: 'customer',
          is_admin: 0,
        }], []];
      }
      if (sql.includes('UPDATE laundry_orders')) return [{ affectedRows: 1 }, []];
      if (sql.includes('SELECT o.id, o.order_number')) {
        return [[{
          id: 9,
          order_number: 'FML-2026-0009',
          status: 'ready_for_pickup',
          shop_name: 'Fresh Fold',
          submitted_at: '2026-12-01T09:00:00.000Z',
          updated_at: '2026-12-01T10:00:00.000Z',
        }], []];
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };
  const server = await createTestServer(pool, authenticatedAs('owner-123'));
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/9/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'ready_for_pickup' }),
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.order.status, 'ready_for_pickup');
  assert.deepEqual(calls[1].params, ['ready_for_pickup', '9']);

  const customerServer = await createTestServer(pool);
  t.after(() => customerServer.close());
  const deniedResponse = await fetch(`${customerServer.baseUrl}/9/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'washing' }),
  });
  assert.equal(deniedResponse.status, 403);
});


test('administrators can create orders and update statuses regardless of account role', async (t) => {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });

      if (sql.includes('FROM laundry_shops AS s')) {
        return [[{
          id: 7,
          owner_user_id: null,
          account_role: 'customer',
          is_admin: 1,
        }], []];
      }

      if (sql.includes('s.owner_user_id')) {
        return [[{
          id: 9,
          owner_user_id: null,
          account_role: 'customer',
          is_admin: 1,
        }], []];
      }

      if (sql.includes('FROM users')) {
        return [[{ id: params[0] }], []];
      }

      if (sql.includes('INSERT INTO laundry_orders')) {
        return [{ insertId: '9', affectedRows: 1 }, []];
      }

      if (sql.includes('UPDATE laundry_orders')) {
        return [{ affectedRows: 1 }, []];
      }

      if (sql.includes('SELECT o.id, o.order_number')) {
        return [[{
          id: 9,
          order_number: 'FML-2026-0009',
          status: calls.some((call) => call.sql.includes('UPDATE laundry_orders'))
            ? 'ready_for_pickup'
            : 'pending',
          shop_name: 'Fresh Fold',
          submitted_at: '2026-12-01T09:00:00.000Z',
          updated_at: '2026-12-01T10:00:00.000Z',
        }], []];
      }

      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };

  const server = await createTestServer(pool, authenticatedAs('admin-123'));
  t.after(() => server.close());

  const createResponse = await fetch(server.baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopId: 7,
      customerId: 'f4f1a92a-32a1-4ad7-89fb-e8f508694e43',
      orderNumber: 'FML-2026-0009',
    }),
  });

  assert.equal(createResponse.status, 201);

  const updateResponse = await fetch(`${server.baseUrl}/9/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'ready_for_pickup' }),
  });

  assert.equal(updateResponse.status, 200);
  assert.equal((await updateResponse.json()).order.status, 'ready_for_pickup');
});

test('order status updates reject invalid IDs and statuses', async (t) => {
  let databaseCalls = 0;
  const pool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };
  const server = await createTestServer(pool, authenticatedAs('admin-123'));
  t.after(() => server.close());

  const invalidIdResponse = await fetch(`${server.baseUrl}/bad/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'washing' }),
  });
  const invalidStatusResponse = await fetch(`${server.baseUrl}/1/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' }),
  });

  assert.equal(invalidIdResponse.status, 400);
  assert.equal(invalidStatusResponse.status, 400);
  assert.equal(databaseCalls, 0);

  const invalidOrderResponse = await fetch(server.baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      shopId: 0,
      customerId: 'not-a-uuid',
      orderNumber: '',
    }),
  });
  assert.equal(invalidOrderResponse.status, 400);
  assert.equal(databaseCalls, 0);
});
