
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import session from 'express-session';

import { createAdminRouter } from '../src/routes/admin.routes.js';
import { errorHandler } from '../src/middleware/error-handler.js';

async function createTestServer(adminPool) {
  const app = express();

  app.use(express.json());

  app.use(session({
    name: 'find_my_laundry.sid',
    secret: 'test-session-secret-with-more-than-32-characters',
    resave: false,
    saveUninitialized: false,
    store: new session.MemoryStore(),
    cookie: {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      maxAge: 60 * 60 * 1000,
    },
  }));

  // Test-only endpoint for creating authenticated sessions.
  app.post('/test/login', (req, res) => {
    req.session.userId = req.body.userId;
    return res.json({ message: 'Test session created.' });
  });

  app.use('/api/admin', createAdminRouter(adminPool));
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,

    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections();
    }),
  };
}

async function createSession(baseUrl, userId) {
  const response = await fetch(`${baseUrl}/test/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });

  const cookie = response.headers.get('set-cookie');

  assert.equal(response.status, 200);
  assert.ok(cookie);

  return cookie.split(';', 1)[0];
}

test('admin routes reject requests without an authenticated session', async (t) => {
  const adminPool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/api/admin/shops`);
  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(
    data.message,
    'You must be logged in to access this resource.',
  );
});

test('admin routes reject authenticated non-admin users', async (t) => {
  const adminPool = {
    async execute(sql, params) {
      assert.match(sql, /SELECT is_admin FROM users/);
      assert.deepEqual(params, ['user-123']);

      return [[{ is_admin: 0 }], []];
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const response = await fetch(`${server.baseUrl}/api/admin/shops`, {
    headers: { Cookie: cookie },
  });

  const data = await response.json();

  assert.equal(response.status, 403);
  assert.equal(data.error, 'Admin access only.');
});


test('admin can retrieve laundry shops and reviews', async (t) => {
  const adminPool = {
    async execute(sql, params) {
      assert.match(sql, /SELECT is_admin FROM users/);
      assert.deepEqual(params, ['admin-123']);

      return [[{ is_admin: 1 }], []];
    },

    async query(sql) {
      if (/FROM laundry_shops/.test(sql)) {
        return [[
          {
            id: 1,
            name: 'Wash Your Problems',
            address: 'Naga City',
            price: '120.00',
            distance: '0.20',
            rating: '4.5',
            description: 'Sample shop.',
            services: '["Self-Service"]',
            latitude: 13.625,
            longitude: 123.177,
            openUntil: '11 PM',
            image: 'https://example.com/shop.jpg',
            isActive: 1,
          },
        ], []];
      }

      if (/FROM laundry_shop_reviews/.test(sql)) {
        return [[
          {
            id: 10,
            authorName: 'Test Reviewer',
            rating: 5,
            comment: 'Excellent service.',
            status: 'published',
            shopName: 'Wash Your Problems',
          },
        ], []];
      }

      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const shopsResponse = await fetch(
    `${server.baseUrl}/api/admin/shops`,
    { headers: { Cookie: cookie } },
  );

  const shopsData = await shopsResponse.json();

  assert.equal(shopsResponse.status, 200);
  assert.equal(shopsData.shops.length, 1);
  assert.equal(shopsData.shops[0].name, 'Wash Your Problems');
  assert.equal(shopsData.shops[0].price, 120);
  assert.equal(shopsData.shops[0].isActive, true);
  assert.deepEqual(shopsData.shops[0].services, ['Self-Service']);

  const reviewsResponse = await fetch(
    `${server.baseUrl}/api/admin/reviews`,
    { headers: { Cookie: cookie } },
  );

  const reviewsData = await reviewsResponse.json();

  assert.equal(reviewsResponse.status, 200);
  assert.equal(reviewsData.reviews.length, 1);
  assert.equal(reviewsData.reviews[0].authorName, 'Test Reviewer');
  assert.equal(reviewsData.reviews[0].status, 'published');
});


test('admin can create a laundry shop', async (t) => {
  const calls = [];

  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      calls.push({ sql, params });

      return [{ insertId: 25, affectedRows: 1 }, []];
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(`${server.baseUrl}/api/admin/shops`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'Test Laundry Shop',
      address: 'Naga City',
      price: 120,
      distance: 0.5,
      openUntil: '10 PM',
      image: 'https://example.com/laundry.jpg',
      latitude: 13.625,
      longitude: 123.177,
      description: 'Test shop.',
      services: ['Self-Service'],
      isActive: true,
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 201);
  assert.equal(data.id, 25);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /INSERT INTO laundry_shops/);
  assert.ok(calls[0].params.includes('Test Laundry Shop'));
});

test('admin shop creation rejects invalid input', async (t) => {
  let insertCalls = 0;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      insertCalls += 1;
      return [{ insertId: 1 }, []];
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(`${server.baseUrl}/api/admin/shops`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: '',
      price: -10,
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.error, 'Shop name is required.');
  assert.equal(insertCalls, 0);
});

test('admin can publish a laundry shop review', async (t) => {
  const calls = [];

  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      calls.push({ sql, params });
      return [{ affectedRows: 1 }, []];
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/reviews/10`,
    {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'published' }),
    },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].sql, /UPDATE laundry_shop_reviews SET is_visible/);
  assert.deepEqual(calls[0].params, [1, '10']);
});

test('admin review moderation rejects invalid status', async (t) => {
  let updateCalls = 0;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      updateCalls += 1;
      return [{ affectedRows: 1 }, []];
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/reviews/10`,
    {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'approved' }),
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.error, 'Invalid review status.');
  assert.equal(updateCalls, 0);
});
