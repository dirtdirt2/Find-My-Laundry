import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { createProfileRouter } from '../src/routes/profile.routes.js';
import {
  errorHandler,
  notFoundHandler,
} from '../src/middleware/error-handler.js';

async function createTestServer(pool, requireAuth) {
  const app = express();

  app.use(express.json());
  app.use('/api/profile', createProfileRouter({ pool, requireAuth }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}/api/profile`,

    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections();
    }),
  };
}

function authenticatedAs(userId) {
  return (req, _res, next) => {
    req.user = { id: userId };
    next();
  };
}

function createUserRow(overrides = {}) {
  return {
    id: 'user-123',
    full_name: 'Curt Aldre Olila',
    email: 'curt@example.com',
    phone_number: '+63 912 345 6789',
    location: 'Naga City, Camarines Sur',
    email_verified: 1,
    ...overrides,
  };
}

test('GET /api/profile returns the authenticated user profile', async (t) => {
  const calls = [];

  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });
      return [[createUserRow()], []];
    },
  };

  const server = await createTestServer(
    pool,
    authenticatedAs('user-123'),
  );

  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 200);

  assert.deepEqual(data.user, {
    id: 'user-123',
    fullName: 'Curt Aldre Olila',
    email: 'curt@example.com',
    phoneNumber: '+63 912 345 6789',
    location: 'Naga City, Camarines Sur',
    emailVerified: true,
  });

  assert.deepEqual(calls[0].params, ['user-123']);
});

test('GET /api/profile returns 404 when the user does not exist', async (t) => {
  const pool = {
    async execute() {
      return [[], []];
    },
  };

  const server = await createTestServer(
    pool,
    authenticatedAs('missing-user'),
  );

  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 404);
  assert.equal(data.error, 'User profile not found.');
});

test('PUT /api/profile updates editable fields and keeps account email unchanged', async (t) => {
  const calls = [];

  const updatedUser = createUserRow({
    full_name: 'Updated User',
    phone_number: '+63 999 123 4567',
    location: 'Naga City',
  });

  const pool = {
    async execute(sql, params) {
      calls.push({ sql, params });

      if (sql.includes('UPDATE users')) {
        return [{ affectedRows: 1 }, []];
      }

      if (sql.includes('SELECT id, full_name')) {
        return [[updatedUser], []];
      }

      throw new Error('Unexpected SQL query.');
    },
  };

  const server = await createTestServer(
    pool,
    authenticatedAs('user-123'),
  );

  t.after(() => server.close());

  const response = await fetch(server.baseUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fullName: '  Updated User  ',
      phoneNumber: ' +63 999 123 4567 ',
      location: ' Naga City ',
      email: 'attacker@example.com',
      id: 'another-user',
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.message, 'Profile updated successfully.');

  assert.equal(data.user.fullName, 'Updated User');
  assert.equal(data.user.email, 'curt@example.com');
  assert.equal(data.user.phoneNumber, '+63 999 123 4567');
  assert.equal(data.user.location, 'Naga City');

  assert.deepEqual(calls[0].params, [
    'Updated User',
    '+63 999 123 4567',
    'Naga City',
    'user-123',
  ]);
});

test('PUT /api/profile rejects invalid profile information', async (t) => {
  let databaseCalls = 0;

  const pool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };

  const server = await createTestServer(
    pool,
    authenticatedAs('user-123'),
  );

  t.after(() => server.close());

  const invalidProfiles = [
    {
      fullName: 'A',
      phoneNumber: '',
      location: '',
    },
    {
      fullName: 'Valid Name',
      phoneNumber: 'invalid-phone',
      location: '',
    },
    {
      fullName: 'Valid Name',
      phoneNumber: '',
      location: 'A'.repeat(161),
    },
    {
      fullName: '',
      phoneNumber: '',
      location: '',
    },
  ];

  for (const profile of invalidProfiles) {
    const response = await fetch(server.baseUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(profile),
    });

    assert.equal(response.status, 400);
  }

  assert.equal(databaseCalls, 0);
});

test('Profile endpoints reject unauthenticated requests', async (t) => {
  let databaseCalls = 0;

  const pool = {
    async execute() {
      databaseCalls += 1;
      return [[], []];
    },
  };

  const requireAuth = (_req, res) => {
    return res.status(401).json({
      error: 'Authentication required.',
    });
  };

  const server = await createTestServer(pool, requireAuth);

  t.after(() => server.close());

  const getResponse = await fetch(server.baseUrl);

  const putResponse = await fetch(server.baseUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fullName: 'Updated User',
      phoneNumber: '',
      location: '',
    }),
  });

  assert.equal(getResponse.status, 401);
  assert.equal(putResponse.status, 401);
  assert.equal(databaseCalls, 0);
});

test('Profile endpoints return safe errors when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});

  const pool = {
    async execute() {
      throw new Error('Sensitive database connection details');
    },
  };

  const server = await createTestServer(
    pool,
    authenticatedAs('user-123'),
  );

  t.after(() => server.close());

  const response = await fetch(server.baseUrl);
  const data = await response.json();

  assert.equal(response.status, 500);
  assert.equal(data.error, 'An unexpected server error occurred.');

  assert.doesNotMatch(
    data.error,
    /Sensitive database connection details/,
  );
});
