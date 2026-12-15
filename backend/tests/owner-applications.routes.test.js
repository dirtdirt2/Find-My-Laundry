import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import session from 'express-session';

import { createOwnerApplicationsRouter } from '../src/routes/owner-applications.routes.js';
import { requireAuth } from '../src/middleware/require-auth.js';
import { errorHandler } from '../src/middleware/error-handler.js';

async function createTestServer(pool, options = {}) {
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

  app.post('/test/login', (req, res) => {
    req.session.userId = req.body.userId;
    return res.json({ message: 'Test session created.' });
  });

  app.use(
    '/api/owner-applications',
    createOwnerApplicationsRouter({
      pool,
      requireAuth,
      uploadEvidence: options.uploadEvidence,
      deleteEvidence: options.deleteEvidence,
      uploadShopImage: options.uploadShopImage,
      deleteShopImage: options.deleteShopImage,
    }),
  );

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

test('owner applications reject requests without an authenticated session', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  const server = await createTestServer(pool);
  t.after(() => server.close());

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
    },
  );

  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(
    data.message,
    'You must be logged in to access this resource.',
  );
});

test('owner applications reject submissions without evidence documents', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  const server = await createTestServer(pool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    data.error,
    'Please upload at least one supporting evidence document.',
  );
});

test('owner applications reject users with unverified email addresses', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Pool execute should not be called.');
    },

    async getConnection() {
      return {
        async beginTransaction() {},

        async execute(sql, params) {
          assert.match(sql, /SELECT email_verified\s+FROM users/);
          assert.deepEqual(params, ['user-123']);

          return [[{ email_verified: 0 }], []];
        },

        async commit() {},

        async rollback() {},

        release() {},
      };
    },
  };

  const deletedAssets = [];

  let uploadedShopPhotoBuffer = null;

  const server = await createTestServer(pool, {
    uploadEvidence: async () => ({
      publicId: 'test/evidence-123.pdf',
      assetId: 'asset-123',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      bytes: 100,
    }),

    deleteEvidence: async (publicId) => {
      deletedAssets.push(publicId);
      return { result: 'ok' };
    },
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');
  formData.append(
    'documents',
    new Blob(['%PDF-1.4\nTest evidence'], {
      type: 'application/pdf',
    }),
    'evidence.pdf',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 403);
  assert.equal(
    data.error,
    'Please verify your email before submitting an application.',
  );

  assert.deepEqual(deletedAssets, ['test/evidence-123.pdf']);
});

test('owner applications reject unsupported evidence file types', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  let uploadCalled = false;

  const server = await createTestServer(pool, {
    uploadEvidence: async () => {
      uploadCalled = true;
      throw new Error('Unsupported file should never be uploaded.');
    },
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');
  formData.append(
    'documents',
    new Blob(['This is not a PDF or image.'], {
      type: 'application/pdf',
    }),
    'fake-evidence.pdf',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    data.error,
    'Only PDF, JPG, PNG, and WebP documents are allowed.',
  );
  assert.equal(uploadCalled, false);
});

test('verified customers can submit existing-shop claims with evidence', async (t) => {
  const queries = [];
  const uploadedFiles = [];

  const pool = {
    async execute() {
      throw new Error('Pool execute should not be called.');
    },

    async getConnection() {
      return {
        async beginTransaction() {},

        async execute(sql, params) {
          queries.push(sql);

          if (/SELECT email_verified\s+FROM users/.test(sql)) {
            assert.deepEqual(params, ['user-123']);
            return [[{ email_verified: 1 }], []];
          }

          if (/SELECT id, owner_user_id\s+FROM laundry_shops/.test(sql)) {
            assert.deepEqual(params, [1]);
            return [[{ id: 1, owner_user_id: null }], []];
          }

          if (/SELECT id\s+FROM laundry_shop_owner_applications/.test(sql)) {
            assert.deepEqual(params, ['user-123', 1, 'pending', 'under_review']);
            return [[], []];
          }

          if (/INSERT INTO laundry_shop_owner_applications/.test(sql)) {
            assert.equal(params[0], 'user-123');
            assert.equal(params[1], 'claim_existing');
            assert.equal(params[2], 1);
            return [{ insertId: 42 }, []];
          }

          if (/INSERT INTO laundry_shop_owner_application_documents/.test(sql)) {
            assert.equal(params[0], 42);
            assert.equal(params[1], 'test/evidence-123.pdf');
            assert.equal(params[2], 'asset-123');
            assert.equal(params[3], 'raw');
            assert.equal(params[4], 'authenticated');
            return [{ insertId: 100 }, []];
          }

          throw new Error(`Unexpected SQL: ${sql}`);
        },

        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };

  const server = await createTestServer(pool, {
    uploadEvidence: async (buffer, format) => {
      uploadedFiles.push({ buffer, format });

      return {
        publicId: 'test/evidence-123.pdf',
        assetId: 'asset-123',
        resourceType: 'raw',
        deliveryType: 'authenticated',
        format: 'pdf',
        bytes: buffer.length,
      };
    },

    deleteEvidence: async () => ({ result: 'ok' }),
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');
  formData.append(
    'documents',
    new Blob(['%PDF-1.4\nTest evidence'], {
      type: 'application/pdf',
    }),
    'evidence.pdf',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 201);
  assert.equal(data.application.id, 42);
  assert.equal(data.application.applicationType, 'claim_existing');
  assert.equal(data.application.shopId, 1);
  assert.equal(data.application.status, 'pending');
  assert.equal(data.application.documentCount, 1);

  assert.equal(uploadedFiles.length, 1);
  assert.equal(uploadedFiles[0].format, 'pdf');

  assert.equal(
    queries.some((sql) => /INSERT INTO laundry_shop_owner_applications/.test(sql)),
    true,
  );

  assert.equal(
    queries.some((sql) => /INSERT INTO laundry_shop_owner_application_documents/.test(sql)),
    true,
  );
});

test('owner applications reject claims for shops that already have an owner', async (t) => {
  const deletedAssets = [];

  const pool = {
    async execute() {
      throw new Error('Pool execute should not be called.');
    },

    async getConnection() {
      return {
        async beginTransaction() {},

        async execute(sql, params) {
          if (/SELECT email_verified\s+FROM users/.test(sql)) {
            return [[{ email_verified: 1 }], []];
          }

          if (/SELECT id, owner_user_id\s+FROM laundry_shops/.test(sql)) {
            assert.deepEqual(params, [1]);
            return [[{ id: 1, owner_user_id: 'another-user' }], []];
          }

          throw new Error(`Unexpected SQL: ${sql}`);
        },

        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };

  const server = await createTestServer(pool, {
    uploadEvidence: async () => ({
      publicId: 'test/evidence-123.pdf',
      assetId: 'asset-123',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      bytes: 100,
    }),

    deleteEvidence: async (publicId) => {
      deletedAssets.push(publicId);
      return { result: 'ok' };
    },
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');
  formData.append(
    'documents',
    new Blob(['%PDF-1.4\nTest evidence'], {
      type: 'application/pdf',
    }),
    'evidence.pdf',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 409);
  assert.equal(data.error, 'This laundry shop already has an owner.');

  assert.deepEqual(deletedAssets, ['test/evidence-123.pdf']);
});

test('owner applications reject duplicate active claims by the same applicant', async (t) => {
  const deletedAssets = [];

  const pool = {
    async execute() {
      throw new Error('Pool execute should not be called.');
    },

    async getConnection() {
      return {
        async beginTransaction() {},

        async execute(sql, params) {
          if (/SELECT email_verified\s+FROM users/.test(sql)) {
            return [[{ email_verified: 1 }], []];
          }

          if (/SELECT id, owner_user_id\s+FROM laundry_shops/.test(sql)) {
            assert.deepEqual(params, [1]);
            return [[{ id: 1, owner_user_id: null }], []];
          }

          if (/SELECT id\s+FROM laundry_shop_owner_applications/.test(sql)) {
            assert.deepEqual(params, ['user-123', 1, 'pending', 'under_review']);
            return [[{ id: 42 }], []];
          }

          throw new Error(`Unexpected SQL: ${sql}`);
        },

        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };

  const server = await createTestServer(pool, {
    uploadEvidence: async () => ({
      publicId: 'test/evidence-duplicate.pdf',
      assetId: 'asset-duplicate',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format: 'pdf',
      bytes: 100,
    }),

    deleteEvidence: async (publicId) => {
      deletedAssets.push(publicId);
      return { result: 'ok' };
    },
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();
  formData.append('applicationType', 'claim_existing');
  formData.append('shopId', '1');
  formData.append(
    'documents',
    new Blob(['%PDF-1.4\nTest evidence'], {
      type: 'application/pdf',
    }),
    'evidence.pdf',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 409);
  assert.equal(
    data.error,
    'You already have an active application for this shop.',
  );

  assert.deepEqual(deletedAssets, ['test/evidence-duplicate.pdf']);
});

test('verified customers can submit new-shop applications with evidence', async (t) => {
  let insertedApplication;
  let insertedDocument;
  let uploadedShopPhotoBuffer = null;

  const pool = {
    async execute() {
      throw new Error('Pool execute should not be called.');
    },

    async getConnection() {
      return {
        async beginTransaction() {},

        async execute(sql, params) {
          if (/SELECT email_verified\s+FROM users/.test(sql)) {
            assert.deepEqual(params, ['user-123']);
            return [[{ email_verified: 1 }], []];
          }

          if (/INSERT INTO laundry_shop_owner_applications/.test(sql)) {
            insertedApplication = params;

            return [{ insertId: 43 }, []];
          }

          if (/INSERT INTO laundry_shop_owner_application_documents/.test(sql)) {
            insertedDocument = params;

            return [{ insertId: 101 }, []];
          }

          throw new Error(`Unexpected SQL: ${sql}`);
        },

        async commit() {},
        async rollback() {},
        release() {},
      };
    },
  };

  const server = await createTestServer(pool, {
    uploadEvidence: async (buffer, format) => ({
      publicId: 'test/new-shop-evidence.pdf',
      assetId: 'asset-new-shop',
      resourceType: 'raw',
      deliveryType: 'authenticated',
      format,
      bytes: buffer.length,
    }),

    deleteEvidence: async () => ({ result: 'ok' }),

    uploadShopImage: async (buffer) => {
      uploadedShopPhotoBuffer = buffer;

      return {
        secure_url: 'https://res.cloudinary.com/test/image/upload/shop-photo.png',
        public_id: 'find-my-laundry/shops/test-shop-photo',
      };
    },

    deleteShopImage: async () => ({ result: 'ok' }),
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const proposedShopData = {
    name: 'Fresh Laundry Test Shop',
    address: 'Naga City',
    price: 100,
    distance: 0,
    openUntil: '9 PM',
    image: 'https://example.com/untrusted-photo.jpg',
    description: 'A test laundry business.',
    services: [
      {
        name: 'Wash and Dry',
        price: 100,
        priceUnit: 'per load',
      },
    ],
    operatingHours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      opensAt: '08:00',
      closesAt: '21:00',
      isClosed: false,
    })),
  };

  const formData = new FormData();

  formData.append('applicationType', 'new_shop');
  formData.append(
    'proposedShopData',
    JSON.stringify(proposedShopData),
  );

  formData.append(
    'documents',
    new Blob(['%PDF-1.4\nBusiness evidence'], {
      type: 'application/pdf',
    }),
    'business-evidence.pdf',
  );

  formData.append(
    'shopPhoto',
    new Blob([
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
        'base64',
      ),
    ], {
      type: 'image/png',
    }),
    'shop-photo.png',
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 201);
  assert.equal(data.application.id, 43);
  assert.equal(data.application.applicationType, 'new_shop');
  assert.equal(data.application.shopId, null);
  assert.equal(data.application.status, 'pending');
  assert.equal(data.application.documentCount, 1);

  assert.ok(insertedApplication);

  const savedShopData = JSON.parse(insertedApplication[3]);

  assert.equal(savedShopData.shop.name, 'Fresh Laundry Test Shop');
  assert.equal(
    savedShopData.shop.image_url,
    'https://res.cloudinary.com/test/image/upload/shop-photo.png',
  );
  assert.ok(uploadedShopPhotoBuffer);
  assert.ok(uploadedShopPhotoBuffer.length > 8);
  assert.equal(savedShopData.shop.is_active, 0);
  assert.equal(savedShopData.services.length, 1);
  assert.equal(savedShopData.operatingHours.length, 7);

  assert.ok(insertedDocument);
  assert.equal(insertedDocument[0], 43);
  assert.equal(insertedDocument[1], 'test/new-shop-evidence.pdf');
  assert.equal(insertedDocument[4], 'authenticated');
});

test('new-shop applications reject invalid shop information before uploading evidence', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  let uploadCalled = false;

  const server = await createTestServer(pool, {
    uploadEvidence: async () => {
      uploadCalled = true;
      throw new Error('Invalid shop information should prevent uploads.');
    },
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const formData = new FormData();

  formData.append('applicationType', 'new_shop');
  formData.append(
    'proposedShopData',
    JSON.stringify({
      name: '',
      address: 'Naga City',
      price: 100,
      services: [],
    }),
  );

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: formData,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.error, 'Shop name is required.');
  assert.equal(uploadCalled, false);
});

test('applicants can view their own application history without private evidence data', async (t) => {
  const pool = {
    async execute(sql, params) {
      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        assert.deepEqual(params, ['user-123']);

        assert.match(sql, /WHERE a\.applicant_user_id = \?/);
        assert.doesNotMatch(sql, /admin_notes|cloudinary_public_id|cloudinary_asset_id/);

        return [[
          {
            id: 42,
            application_type: 'new_shop',
            shop_id: null,
            proposed_shop_data: JSON.stringify({
              shop: {
                name: 'Fresh Laundry Test Shop',
              },
              services: [],
              operatingHours: [],
            }),
            status: 'pending',
            decision_reason: null,
            created_at: new Date('2026-12-14T10:00:00Z'),
            updated_at: new Date('2026-12-14T10:00:00Z'),
            reviewed_at: null,
            shop_name: null,
          },
        ], []];
      }

      if (/FROM laundry_shop_owner_application_documents/.test(sql)) {
        assert.deepEqual(params, [42]);

        assert.doesNotMatch(
          sql,
          /cloudinary_public_id|cloudinary_asset_id/,
        );

        return [[
          {
            application_id: 42,
            original_filename: 'business-evidence.pdf',
            mime_type: 'application/pdf',
            file_size_bytes: 2048,
            uploaded_at: new Date('2026-12-14T09:55:00Z'),
          },
        ], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  const server = await createTestServer(pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'user-123');

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      headers: { Cookie: cookie },
    },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.applications.length, 1);

  const application = data.applications[0];

  assert.equal(application.id, 42);
  assert.equal(application.applicationType, 'new_shop');
  assert.equal(application.shopName, 'Fresh Laundry Test Shop');
  assert.equal(application.status, 'pending');
  assert.equal(application.documentCount, 1);

  assert.equal(
    application.documents[0].filename,
    'business-evidence.pdf',
  );

  assert.equal(
    application.documents[0].mimeType,
    'application/pdf',
  );

  assert.equal(application.documents[0].fileSizeBytes, 2048);

  assert.equal('adminNotes' in application, false);
  assert.equal('cloudinaryPublicId' in application.documents[0], false);
  assert.equal('cloudinaryAssetId' in application.documents[0], false);
  assert.equal('secureUrl' in application.documents[0], false);
});

test('applicants with no applications receive an empty history', async (t) => {
  const pool = {
    async execute(sql, params) {
      assert.match(sql, /FROM laundry_shop_owner_applications a/);
      assert.deepEqual(params, ['new-user']);

      return [[], []];
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  const server = await createTestServer(pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'new-user');

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
    {
      headers: { Cookie: cookie },
    },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data, { applications: [] });
});

test('application history rejects requests without an authenticated session', async (t) => {
  const pool = {
    async execute() {
      throw new Error('Database should not be queried.');
    },

    async getConnection() {
      throw new Error('A database connection should not be requested.');
    },
  };

  const server = await createTestServer(pool);

  t.after(() => server.close());

  const response = await fetch(
    `${server.baseUrl}/api/owner-applications`,
  );

  const data = await response.json();

  assert.equal(response.status, 401);
  assert.equal(
    data.message,
    'You must be logged in to access this resource.',
  );
});
