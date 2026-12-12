import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { createShopRouter } from '../src/routes/shops.routes.js';
import {
  errorHandler,
  notFoundHandler,
} from '../src/middleware/error-handler.js';

async function createTestServer(shopPool) {
  const app = express();

  app.use('/api/shops', createShopRouter(shopPool));
  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}/api/shops`,

    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections();
    }),
  };
}

function createShopRow(overrides = {}) {
  return {
    id: 1,
    name: 'Wash Your Problems',
    rating: '4.4',
    services: '["Self-Service","Full-Service"]',
    price: '120.00',
    distance: '0.20',
    open_until: '11 PM',
    image_url: 'https://example.com/laundry.jpg',
    address: 'Naga City, Camarines Sur',
    description: 'Sample laundry shop.',
    ...overrides,
  };
}

test('GET /api/shops returns laundry shops with correctly formatted data', async (t) => {
  const calls = [];

  const shopPool = {
    async execute(sql, params) {
      calls.push({ sql, params });

      return [[
        createShopRow(),
        createShopRow({
          id: 2,
          name: 'Seoul Hanger Laundry Shop',
          services: '{"invalid":"format"}',
        }),
      ], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.shops.length, 2);

  assert.deepEqual(data.shops[0], {
    id: 1,
    name: 'Wash Your Problems',
    rating: 4.4,
    services: ['Self-Service', 'Full-Service'],
    price: 120,
    distance: 0.2,
    openUntil: '11 PM',
    image: 'https://example.com/laundry.jpg',
    address: 'Naga City, Camarines Sur',
    description: 'Sample laundry shop.',
  });

  assert.deepEqual(data.shops[1].services, []);
  assert.match(calls[0].sql, /WHERE is_active = 1/);
});

test('GET /api/shops/:id returns one laundry shop', async (t) => {
  const calls = [];

  const shopPool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      return [[createShopRow({ id: 7 })], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.shop.id, 7);
  assert.equal(data.shop.name, 'Wash Your Problems');
  assert.deepEqual(calls[0].params, [7]);
});

test('GET /api/shops/:id rejects invalid shop IDs', async (t) => {
  let databaseCalls = 0;

  const shopPool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  for (const id of ['abc', '0', '-2', '1.5']) {
    const response = await fetch(`${server.baseUrl}/${id}`);
    const data = await response.json();

    assert.equal(response.status, 400);
    assert.equal(
      data.error,
      'Shop ID must be a positive integer.'
    );
  }

  assert.equal(databaseCalls, 0);
});

test('GET /api/shops/:id returns 404 when the shop does not exist', async (t) => {
  const shopPool = {
    async execute() {
      return [[], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/999`);
  const data = await response.json();

  assert.equal(response.status, 404);
  assert.equal(data.error, 'Laundry shop not found.');
});

test('GET /api/shops returns a safe error when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});

  const shopPool = {
    async execute() {
      throw new Error('Sensitive database connection details');
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 500);
  assert.equal(
    data.error,
    'An unexpected server error occurred.'
  );

  assert.doesNotMatch(
    data.error,
    /Sensitive database connection details/
  );
});
