
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import session from 'express-session';

import { createAdminRouter } from '../src/routes/admin.routes.js';
import { errorHandler } from '../src/middleware/error-handler.js';

async function createTestServer(
  adminPool,
  uploadImage,
  generateEvidenceDownloadUrl,
) {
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

  app.use(
    '/api/admin',
    createAdminRouter(adminPool, {
      uploadImage,
      generateEvidenceDownloadUrl,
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
    if (/SELECT is_admin FROM users/.test(sql)) {
      assert.deepEqual(params, ['admin-123']);
      return [[{ is_admin: 1 }], []];
    }

    if (/FROM laundry_shop_services/.test(sql)) {
      assert.deepEqual(params, [1]);
      return [[], []];
    }

    if (/FROM laundry_shop_hours/.test(sql)) {
      assert.deepEqual(params, [1]);
      return [[
        {
          dayOfWeek: 0,
          opensAt: '07:00:00',
          closesAt: '21:00:00',
          isClosed: 0,
        },
        {
          dayOfWeek: 1,
          opensAt: null,
          closesAt: null,
          isClosed: 1,
        },
      ], []];
    }

    throw new Error(`Unexpected SQL execute: ${sql}`);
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
  assert.equal(shopsData.shops[0].operatingHours.length, 7);
  assert.equal(shopsData.shops[0].operatingHours[0].opensAt, '07:00');
  assert.equal(shopsData.shops[0].operatingHours[0].closesAt, '21:00');
  assert.equal(shopsData.shops[0].operatingHours[0].isClosed, false);
  assert.equal(shopsData.shops[0].operatingHours[1].opensAt, null);
  assert.equal(shopsData.shops[0].operatingHours[1].isClosed, true);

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

        throw new Error(`Unexpected pool SQL: ${sql}`);
      },

      async getConnection() {
        return {
          async beginTransaction() {},

          async execute(sql, params) {
            calls.push({ sql, params });

            if (/INSERT INTO laundry_shops/.test(sql)) {
              return [{ insertId: 25, affectedRows: 1 }, []];
            }

            return [{ affectedRows: 1 }, []];
          },

          async commit() {},
          async rollback() {},
          release() {},
        };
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
    assert.equal(calls.length, 3);

  assert.match(calls[0].sql, /INSERT INTO laundry_shops/);
  assert.ok(calls[0].params.includes('Test Laundry Shop'));

  assert.match(calls[1].sql, /DELETE FROM laundry_shop_services/);

  assert.match(calls[2].sql, /INSERT INTO laundry_shop_services/);
  assert.deepEqual(calls[2].params, [
    25,
    'Self-Service',
    120,
    'per load',
    0,
  ]);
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


test('admin can upload a shop image', async (t) => {
  let uploadedBuffer;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool, async (buffer) => {
    uploadedBuffer = buffer;

    return {
      secure_url: 'https://res.cloudinary.com/test/shop.jpg',
      public_id: 'find-my-laundry/shops/shop',
    };
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');
  const form = new FormData();

  form.append(
    'image',
    new Blob(['test image content'], { type: 'image/jpeg' }),
    'shop.jpg',
  );

  const response = await fetch(
    `${server.baseUrl}/api/admin/uploads/shop-image`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.image, 'https://res.cloudinary.com/test/shop.jpg');
  assert.equal(data.publicId, 'find-my-laundry/shops/shop');
  assert.ok(Buffer.isBuffer(uploadedBuffer));
  assert.equal(uploadedBuffer.toString(), 'test image content');
});

test('shop image upload rejects requests without an image', async (t) => {
  const adminPool = {
    async execute() {
      return [[{ is_admin: 1 }], []];
    },
  };

  const server = await createTestServer(
    adminPool,
    async () => {
      throw new Error('Uploader should not be called.');
    },
  );

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/uploads/shop-image`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: new FormData(),
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(data.error, 'Please select an image to upload.');
});

test('shop image upload rejects unsupported image formats', async (t) => {
  const adminPool = {
    async execute() {
      return [[{ is_admin: 1 }], []];
    },
  };

  const server = await createTestServer(adminPool, async () => {
    throw new Error('Uploader should not be called.');
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');
  const form = new FormData();

  form.append(
    'image',
    new Blob(['not an image'], { type: 'image/gif' }),
    'shop.gif',
  );

  const response = await fetch(
    `${server.baseUrl}/api/admin/uploads/shop-image`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    data.error,
    'Only JPG, PNG, and WebP images are allowed.',
  );
});

test('shop image upload rejects files larger than 5 MB', async (t) => {
  const adminPool = {
    async execute() {
      return [[{ is_admin: 1 }], []];
    },
  };

  const server = await createTestServer(adminPool, async () => {
    throw new Error('Uploader should not be called.');
  });

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');
  const form = new FormData();

  form.append(
    'image',
    new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], {
      type: 'image/jpeg',
    }),
    'large.jpg',
  );

  const response = await fetch(
    `${server.baseUrl}/api/admin/uploads/shop-image`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 413);
  assert.equal(data.error, 'Image must be 5 MB or smaller.');
});

test('non-admin users cannot upload shop images', async (t) => {
  const adminPool = {
    async execute() {
      return [[{ is_admin: 0 }], []];
    },
  };

  const server = await createTestServer(
    adminPool,
    async () => {
      throw new Error('Uploader should not be called.');
    },
  );

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'customer-123');
  const form = new FormData();

  form.append(
    'image',
    new Blob(['test image content'], { type: 'image/jpeg' }),
    'shop.jpg',
  );

  const response = await fetch(
    `${server.baseUrl}/api/admin/uploads/shop-image`,
    {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    },
  );

  const data = await response.json();

  assert.equal(response.status, 403);
  assert.equal(data.error, 'Admin access only.');
});

test('admin can retrieve owner applications', async (t) => {
  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        assert.deepEqual(params, []);

        return [[
          {
            id: 42,
            applicant_user_id: 'customer-123',
            application_type: 'new_shop',
            shop_id: null,
            proposed_shop_data: '{"shop":{"name":"Fresh Laundry"}}',
            status: 'pending',
            created_at: new Date('2026-12-14T10:00:00Z'),
            updated_at: new Date('2026-12-14T10:00:00Z'),
            reviewed_at: null,
            applicant_name: 'Test Applicant',
            applicant_email: 'applicant@example.com',
            applicant_phone: '09123456789',
            shop_name: null,
            document_count: '2',
          },
        ], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications`,
    { headers: { Cookie: cookie } },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.applications.length, 1);

  assert.equal(data.applications[0].id, 42);
  assert.equal(data.applications[0].applicant_name, 'Test Applicant');
  assert.equal(data.applications[0].applicant_email, 'applicant@example.com');
  assert.equal(data.applications[0].status, 'pending');
  assert.equal(data.applications[0].documentCount, 2);
});

test('admin can filter owner applications by status', async (t) => {
  let applicationQuery;

  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        applicationQuery = { sql, params };
        return [[], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications?status=pending`,
    { headers: { Cookie: cookie } },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(data.applications, []);

  assert.ok(applicationQuery);
  assert.match(applicationQuery.sql, /WHERE a\.status = \?/);
  assert.deepEqual(applicationQuery.params, ['pending']);
});

test('admin application queue rejects invalid status filters', async (t) => {
  let applicationQueryCalled = false;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        applicationQueryCalled = true;
        return [[], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications?status=invalid`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 400);
  assert.equal(applicationQueryCalled, false);
});

test('non-admin users cannot retrieve owner applications', async (t) => {
  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 0 }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'customer-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 403);
});

test('admin can retrieve owner application details and safe document metadata', async (t) => {
  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        assert.deepEqual(params, [42]);

        return [[{
          id: 42,
          applicant_user_id: 'customer-123',
          application_type: 'new_shop',
          shop_id: null,
          proposed_shop_data: JSON.stringify({
            shop: { name: 'Fresh Laundry' },
            services: [{ name: 'Wash and Fold', price: 100 }],
          }),
          status: 'pending',
          decision_reason: null,
          admin_notes: null,
          created_at: new Date('2026-12-14T10:00:00Z'),
          updated_at: new Date('2026-12-14T10:00:00Z'),
          reviewed_at: null,
          applicant_name: 'Test Applicant',
          applicant_email: 'applicant@example.com',
          applicant_phone: '09123456789',
          shop_name: null,
          shop_address: null,
          shop_description: null,
          shop_phone: null,
          shop_image: null,
          current_owner_user_id: null,
          reviewer_name: null,
        }], []];
      }

      if (/FROM laundry_shop_owner_application_documents/.test(sql)) {
        assert.deepEqual(params, [42]);

        return [[{
          id: 7,
          original_filename: 'business-permit.pdf',
          mime_type: 'application/pdf',
          file_size_bytes: '204800',
          uploaded_at: new Date('2026-12-14T10:05:00Z'),
        }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42`,
    { headers: { Cookie: cookie } },
  );

  const data = await response.json();

  assert.equal(response.status, 200);

  const application = data.application;

  assert.equal(application.id, 42);
  assert.equal(application.applicant.name, 'Test Applicant');
  assert.equal(application.applicant.email, 'applicant@example.com');
  assert.equal(application.applicationType, 'new_shop');
  assert.equal(application.status, 'pending');

  assert.equal(application.proposedShopData.shop.name, 'Fresh Laundry');
  assert.equal(application.documents.length, 1);

  assert.equal(application.documents[0].originalFilename, 'business-permit.pdf');
  assert.equal(application.documents[0].mimeType, 'application/pdf');
  assert.equal(application.documents[0].fileSizeBytes, 204800);

  const responseText = JSON.stringify(data);

  assert.equal(responseText.includes('cloudinary_public_id'), false);
  assert.equal(responseText.includes('cloudinary_asset_id'), false);
  assert.equal(responseText.includes('secure_url'), false);
  assert.equal(responseText.includes('publicId'), false);
});

test('admin application details return 404 when application does not exist', async (t) => {
  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_applications a/.test(sql)) {
        return [[], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/999`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 404);
});

test('admin application details reject invalid IDs', async (t) => {
  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(adminPool);
  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/abc`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 400);
});

test('admin can generate a private evidence download URL', async (t) => {
  let generatedWith;

  const adminPool = {
    async execute(sql, params) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_application_documents/.test(sql)) {
        assert.deepEqual(params, [7, 42]);

        return [[{
          cloudinary_public_id: 'find-my-laundry/owner-evidence/test.pdf',
          resource_type: 'raw',
          delivery_type: 'authenticated',
          file_format: 'pdf',
        }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const generateEvidenceDownloadUrl = (publicId, format) => {
    generatedWith = { publicId, format };
    return 'https://example.com/private-download';
  };

  const server = await createTestServer(
    adminPool,
    undefined,
    generateEvidenceDownloadUrl,
  );

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/documents/7/download`,
    { headers: { Cookie: cookie } },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.downloadUrl, 'https://example.com/private-download');
  assert.equal(data.expiresIn, 300);

  assert.deepEqual(generatedWith, {
    publicId: 'find-my-laundry/owner-evidence/test.pdf',
    format: 'pdf',
  });
});

test('admin cannot download a document through the wrong application ID', async (t) => {
  let generated = false;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_application_documents/.test(sql)) {
        return [[], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(
    adminPool,
    undefined,
    () => {
      generated = true;
      return 'https://example.com/private-download';
    },
  );

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/documents/7/download`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 404);
  assert.equal(generated, false);
});

test('admin evidence downloads reject non-authenticated documents', async (t) => {
  let generated = false;

  const adminPool = {
    async execute(sql) {
      if (/SELECT is_admin FROM users/.test(sql)) {
        return [[{ is_admin: 1 }], []];
      }

      if (/FROM laundry_shop_owner_application_documents/.test(sql)) {
        return [[{
          cloudinary_public_id: 'some-document',
          resource_type: 'raw',
          delivery_type: 'upload',
          file_format: 'pdf',
        }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(
    adminPool,
    undefined,
    () => {
      generated = true;
      return 'https://example.com/private-download';
    },
  );

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/documents/7/download`,
    { headers: { Cookie: cookie } },
  );

  assert.equal(response.status, 500);
  assert.equal(generated, false);
});

function createReviewTestApplication(overrides = {}) {
  const operatingHours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    opensAt: '08:00',
    closesAt: '21:00',
    isClosed: 0,
  }));

  const shop = {
    name: 'Fresh Laundry Test Shop',
    address: 'Naga City',
    price: 100,
    distance: 0,
    open_until: '9 PM',
    image_url: '',
    latitude: null,
    longitude: null,
    phone_number: '',
    description: 'A test laundry business.',
    is_active: 0,
    services: '["Wash and Dry"]',
  };

  return {
    id: 42,
    applicant_user_id: 'applicant-123',
    application_type: 'new_shop',
    shop_id: null,
    proposed_shop_data: JSON.stringify({
      shop,
      services: [
        { name: 'Wash and Dry', price: 100, priceUnit: 'per load' },
      ],
      operatingHours,
    }),
    status: 'pending',
    ...overrides,
  };
}

function createReviewTestPool(application, options = {}) {
  const calls = [];
  let committed = false;
  let rolledBack = false;

  const connection = {
    async beginTransaction() {},
    async commit() {
      committed = true;
    },
    async rollback() {
      rolledBack = true;
    },
    release() {},
    async execute(sql, params = []) {
      calls.push({ sql, params });

      if (/FROM laundry_shop_owner_applications/.test(sql)) {
        return [[application], []];
      }

      if (/SELECT id, owner_user_id/.test(sql)) {
        return [[{
          id: application.shop_id,
          owner_user_id: options.shopOwnerId ?? null,
        }], []];
      }

      if (/INSERT INTO laundry_shops/.test(sql)) {
        return [{
          insertId: 25,
          affectedRows: 1,
        }, []];
      }

      if (/UPDATE laundry_shops/.test(sql)) {
        return [{
          affectedRows: options.ownershipAffectedRows ?? 1,
        }, []];
      }

      if (/UPDATE laundry_shop_owner_applications/.test(sql)) {
        return [{ affectedRows: 1 }, []];
      }

      if (/DELETE FROM laundry_shop_services/.test(sql)) {
        return [{ affectedRows: 0 }, []];
      }

      if (/INSERT INTO laundry_shop_services/.test(sql)) {
        return [{ insertId: 1, affectedRows: 1 }, []];
      }

      if (/DELETE FROM laundry_shop_hours/.test(sql)) {
        return [{ affectedRows: 0 }, []];
      }

      if (/INSERT INTO laundry_shop_hours/.test(sql)) {
        return [{ insertId: 1, affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected transaction SQL: ${sql}`);
    },
  };

  return {
    calls,
    get committed() {
      return committed;
    },
    get rolledBack() {
      return rolledBack;
    },
    pool: {
      async execute(sql) {
        if (/SELECT is_admin FROM users/.test(sql)) {
          return [[{ is_admin: 1 }], []];
        }

        throw new Error(`Unexpected pool SQL: ${sql}`);
      },
      async getConnection() {
        return connection;
      },
    },
  };
}

test('admin approval creates a new inactive shop with services and hours', async (t) => {
  const application = createReviewTestApplication();
  const mock = createReviewTestPool(application);
  const server = await createTestServer(mock.pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/review`,
    {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: 'approved',
        adminNotes: 'Evidence checked.',
      }),
    },
  );

  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.application.status, 'approved');
  assert.equal(data.application.createdShopId, 25);
  assert.equal(mock.committed, true);
  assert.equal(mock.rolledBack, false);

  const shopInsert = mock.calls.find(({ sql }) =>
    /INSERT INTO laundry_shops/.test(sql)
  );

  assert.ok(shopInsert);
  assert.ok(shopInsert.sql.includes('owner_user_id'));


  const columns = shopInsert.sql.match(/\((.*?)\)/s)[1]
    .split(',')
    .map((column) => column.trim());

  assert.equal(
    shopInsert.params[columns.indexOf('owner_user_id')],
    'applicant-123',
  );
  assert.equal(
    shopInsert.params[columns.indexOf('is_active')],
    0,
  );

  assert.equal(
    mock.calls.filter(({ sql }) =>
      /INSERT INTO laundry_shop_services/.test(sql)
    ).length,
    1,
  );

  assert.equal(
    mock.calls.filter(({ sql }) =>
      /INSERT INTO laundry_shop_hours/.test(sql)
    ).length,
    7,
  );
});

test('admin approval assigns ownership of an existing unowned shop', async (t) => {
  const application = createReviewTestApplication({
    application_type: 'claim_existing',
    shop_id: 15,
    proposed_shop_data: null,
  });

  const mock = createReviewTestPool(application);
  const server = await createTestServer(mock.pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/review`,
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

  assert.equal(response.status, 200);
  assert.equal(data.application.status, 'approved');
  assert.equal(data.application.createdShopId, null);
  assert.equal(mock.committed, true);

  const ownershipUpdate = mock.calls.find(({ sql }) =>
    /UPDATE laundry_shops/.test(sql)
  );

  assert.deepEqual(ownershipUpdate.params, ['applicant-123', 15]);
});

test('admin cannot reject an application without a decision reason', async (t) => {
  const application = createReviewTestApplication();
  const mock = createReviewTestPool(application);
  const server = await createTestServer(mock.pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/review`,
    {
      method: 'PATCH',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: 'rejected' }),
    },
  );

  const data = await response.json();

  assert.equal(response.status, 400);
  assert.match(data.error, /decision reason is required/i);
  assert.equal(mock.committed, false);
  assert.equal(mock.rolledBack, false);
});

test('admin cannot approve their own owner application', async (t) => {
  const application = createReviewTestApplication({
    applicant_user_id: 'admin-123',
  });

  const mock = createReviewTestPool(application);
  const server = await createTestServer(mock.pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/review`,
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

  assert.equal(response.status, 403);
  assert.match(data.error, /cannot approve their own applications/i);
  assert.equal(mock.committed, false);
  assert.equal(mock.rolledBack, true);
});

test('admin cannot claim a shop that already has an owner', async (t) => {
  const application = createReviewTestApplication({
    application_type: 'claim_existing',
    shop_id: 15,
    proposed_shop_data: null,
  });

  const mock = createReviewTestPool(application, {
    shopOwnerId: 'another-owner',
  });

  const server = await createTestServer(mock.pool);

  t.after(() => server.close());

  const cookie = await createSession(server.baseUrl, 'admin-123');

  const response = await fetch(
    `${server.baseUrl}/api/admin/owner-applications/42/review`,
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

  assert.equal(response.status, 409);
  assert.match(data.error, /already has an owner/i);
  assert.equal(mock.committed, false);
  assert.equal(mock.rolledBack, true);
});
