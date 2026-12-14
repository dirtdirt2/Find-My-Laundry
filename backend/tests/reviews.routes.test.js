import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { createReviewRouter } from '../src/routes/reviews.routes.js';

function authenticatedAs(userId) {
  return (req, _res, next) => {
    req.user = { id: userId };
    next();
  };
}

async function createTestServer(pool, requireAuth = authenticatedAs('user-123')) {
  const app = express();
  app.use(express.json());
  app.use('/api/shops', createReviewRouter({ pool, requireAuth }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  return {
    baseUrl: `http://127.0.0.1:${server.address().port}/api/shops`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
      server.closeAllConnections();
    }),
  };
}

test('customers can submit a 1-5 star review using their authenticated identity', async (t) => {
  const calls = [];
  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('FROM laundry_shops')) return [[{ id: 7 }], []];
      if (sql.includes('FROM users')) return [[{ full_name: 'Jamie Customer' }], []];
      if (sql.includes('INSERT INTO laundry_shop_reviews')) {
        return [{ insertId: 11, affectedRows: 1 }, []];
      }
      if (sql.includes('FROM laundry_shop_reviews')) {
        return [[{
          id: 11,
          reviewer_name: 'Jamie Customer',
          rating: 5,
          comment: 'Great service.',
          is_visible: 0,
          created_at: '2026-12-01T10:00:00.000Z',
        }], []];
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };

  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rating: 5,
      comment: '  Great service.  ',
      reviewerId: 'another-user',
      reviewerName: 'Impersonated User',
    }),
  });
  const data = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(data.review, {
    id: 11,
    reviewerName: 'Jamie Customer',
    rating: 5,
    comment: 'Great service.',
    createdAt: '2026-12-01T10:00:00.000Z',
    isVisible: false,
    status: 'pending',
  });
  assert.deepEqual(calls[2].params, [
    7,
    'user-123',
    'Jamie Customer',
    5,
    'Great service.',
  ]);
  assert.match(calls[2].sql, /VALUES\s*\(\?,\s*\?,\s*\?,\s*\?,\s*\?,\s*0\)/i);
});

test('review routes reject unauthenticated review submissions', async (t) => {
  let databaseCalls = 0;
  const pool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };
  const requireAuth = (_req, res) => res.status(401).json({ error: 'Authentication required.' });
  const server = await createTestServer(pool, requireAuth);
  t.after(() => server.close());

  const unauthenticatedResponse = await fetch(`${server.baseUrl}/7/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 4, comment: 'Good.' }),
  });
  assert.equal(unauthenticatedResponse.status, 401);

  assert.equal(databaseCalls, 0);

  const authenticatedServer = await createTestServer(pool);
  t.after(() => authenticatedServer.close());
  const invalidResponse = await fetch(`${authenticatedServer.baseUrl}/7/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 6, comment: 'Invalid rating.' }),
  });
  assert.equal(invalidResponse.status, 400);
  assert.equal(databaseCalls, 0);
});

test('review submission validates rating and comment before database access', async (t) => {
  let databaseCalls = 0;
  const pool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };
  const server = await createTestServer(pool);
  t.after(() => server.close());

  for (const review of [
    { rating: 0, comment: 'Too low.' },
    { rating: 2.5, comment: 'Not an integer.' },
    { rating: 4, comment: '   ' },
    { rating: 4, comment: 'x'.repeat(2001) },
  ]) {
    const response = await fetch(`${server.baseUrl}/7/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(review),
    });
    assert.equal(response.status, 400);
  }

  assert.equal(databaseCalls, 0);
});

test('duplicate customer reviews return conflict', async (t) => {
  const pool = {
    async execute(sql) {
      if (sql.includes('FROM laundry_shops')) return [[{ id: 7 }], []];
      if (sql.includes('FROM users')) return [[{ full_name: 'Jamie Customer' }], []];
      if (sql.includes('INSERT INTO laundry_shop_reviews')) {
        const duplicateError = new Error('Duplicate entry.');
        duplicateError.code = 'ER_DUP_ENTRY';
        throw duplicateError;
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };
  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 4, comment: 'Good.' }),
  });
  const data = await response.json();

  assert.equal(response.status, 409);
  assert.match(data.error, /already reviewed/);
});

test('customers can only edit their own review', async (t) => {
  let updateParams;
  let updateSql;
  const pool = {
    async execute(sql, params) {
      if (sql.includes('UPDATE laundry_shop_reviews')) {
        updateParams = params;
        updateSql = sql;
        return [{ affectedRows: 0 }, []];
      }
      if (sql.includes('FROM laundry_shop_reviews')) return [[], []];
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };
  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7/reviews/mine`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 3, comment: 'Updated.' }),
  });

  assert.equal(response.status, 404);
  assert.deepEqual(updateParams, [3, 'Updated.', 7, 'user-123']);
  assert.match(updateSql, /is_visible\s*=\s*0/i);
});

test('customers can update their own review even when the submitted values are unchanged', async (t) => {
  const pool = {
    async execute(sql) {
      if (sql.includes('UPDATE laundry_shop_reviews')) {
        return [{ affectedRows: 0 }, []];
      }
      if (sql.includes('FROM laundry_shop_reviews')) {
        return [[{
          id: 11,
          reviewer_name: 'Jamie Customer',
          rating: 5,
          comment: 'Great service.',
          is_visible: 0,
          created_at: '2026-12-01T10:00:00.000Z',
        }], []];
      }
      throw new Error(`Unexpected SQL query: ${sql}`);
    },
  };
  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7/reviews/mine`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating: 5, comment: 'Great service.' }),
  });
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.review.rating, 5);
  assert.equal(data.review.isVisible, false);
  assert.equal(data.review.status, 'pending');
});
