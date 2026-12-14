import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import session from 'express-session';

import { createLoginController } from '../src/controllers/auth.controller.js';
import { createAuthSessionRouter } from '../src/routes/auth-session.routes.js';
import { errorHandler } from '../src/middleware/error-handler.js';

async function createTestServer(loginUser) {
  const app = express();

  app.use(express.json());

  // Use an in-memory session store instead of the real MySQL store.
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

  // Test-only endpoint that creates an existing session before login.
  app.get('/api/auth/test-session', (req, res) => {
    req.session.userId = 'old-session-user';
    return res.json({ message: 'Test session created.' });
  });

  app.post('/api/auth/login', createLoginController(loginUser));
  const testPool = {
    execute: async () => [[{ is_admin: 0 }]],
  };

  app.use('/api/auth', createAuthSessionRouter(testPool));
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}/api/auth`,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });

      server.closeAllConnections();
    }),
  };
}

function getSessionCookie(response) {
  const header = response.headers.get('set-cookie');

  if (!header) return null;

  return header.split(';', 1)[0];
}

test('login regenerates the session and authenticates the new session', async (t) => {
  const loginUser = async (email, password) => {
    assert.equal(email, 'curt@example.com');
    assert.equal(password, 'correct-password');

    return {
      id: 'user-123',
      fullName: 'Test User',
      email: 'curt@example.com',
      phoneNumber: '',
      location: '',
    };
  };

  const server = await createTestServer(loginUser);
  t.after(() => server.close());

  // First create an existing session to check session regeneration.
  const oldSessionResponse = await fetch(
    `${server.baseUrl}/test-session`,
  );
  const oldCookie = getSessionCookie(oldSessionResponse);

  assert.equal(oldSessionResponse.status, 200);
  assert.ok(oldCookie);

  // Log in using the existing session cookie.
  const loginResponse = await fetch(`${server.baseUrl}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: oldCookie,
    },
    body: JSON.stringify({
      email: '  curt@example.com  ',
      password: 'correct-password',
    }),
  });

  const loginData = await loginResponse.json();
  const newCookie = getSessionCookie(loginResponse);

  assert.equal(loginResponse.status, 200);
  assert.equal(loginData.message, 'Login successful.');
  assert.equal(loginData.user.id, 'user-123');
  assert.ok(newCookie);
  assert.notEqual(newCookie, oldCookie);

  // The new session should identify the authenticated user.
  const meResponse = await fetch(`${server.baseUrl}/me`, {
    headers: { Cookie: newCookie },
  });

  const meData = await meResponse.json();

  assert.equal(meResponse.status, 200);
  assert.equal(meData.authenticated, true);
  assert.equal(meData.user.id, 'user-123');

  // The old session must no longer authenticate the previous user.
  const oldSessionCheck = await fetch(`${server.baseUrl}/me`, {
    headers: { Cookie: oldCookie },
  });

  assert.equal(oldSessionCheck.status, 401);
});

test('GET /me rejects requests without an authenticated session', async (t) => {
  const server = await createTestServer(async () => ({
    id: 'user-123',
  }));

  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/me`);
  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(
    data.message,
    'You must be logged in to access this resource.',
  );
});

test('POST /logout destroys the session and clears its cookie', async (t) => {
  const server = await createTestServer(async () => ({
    id: 'user-123',
  }));

  t.after(() => server.close());

  const loginResponse = await fetch(`${server.baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'curt@example.com',
      password: 'correct-password',
    }),
  });

  const cookie = getSessionCookie(loginResponse);

  assert.equal(loginResponse.status, 200);
  assert.ok(cookie);

  const logoutResponse = await fetch(`${server.baseUrl}/logout`, {
    method: 'POST',
    headers: { Cookie: cookie },
  });

  const logoutData = await logoutResponse.json();
  const clearedCookie = logoutResponse.headers.get('set-cookie');

  assert.equal(logoutResponse.status, 200);
  assert.equal(logoutData.message, 'Logged out successfully.');
  assert.match(clearedCookie, /find_my_laundry\.sid=/);
  assert.match(clearedCookie, /Expires=/);

  // A destroyed session must no longer authorize requests.
  const meResponse = await fetch(`${server.baseUrl}/me`, {
    headers: { Cookie: cookie },
  });

  assert.equal(meResponse.status, 401);
});

test('login rejects invalid credentials with 401', async (t) => {
  const server = await createTestServer(async () => {
    throw new Error('Invalid email or password.');
  });

  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'curt@example.com',
      password: 'wrong-password',
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(data.message, 'Invalid email or password.');
});

test('login rejects unverified accounts with 401', async (t) => {
  const server = await createTestServer(async () => {
    throw new Error('Please verify your email before logging in.');
  });

  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'curt@example.com',
      password: 'correct-password',
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(
    data.message,
    'Please verify your email before logging in.',
  );
});

test('login rejects missing email or password', async (t) => {
  const server = await createTestServer(async () => {
    throw new Error('The login service should not be called.');
  });

  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: '',
      password: '',
    }),
  });

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.message, 'Email and password are required.');
});
