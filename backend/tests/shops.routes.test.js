import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';

import {
  createShopRouter,
  isShopOpenNow,
} from '../src/routes/shops.routes.js';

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

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          json: () => Promise.resolve(JSON.parse(body)),
        });
      });
    }).on('error', reject);
  });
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

function createOperatingHours(overrides = {}) {
  return Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    opensAt: '08:00',
    closesAt: '20:00',
    isClosed: false,
    ...overrides[dayOfWeek],
  }));
}

test('isShopOpenNow returns true during regular operating hours', () => {
  const hours = createOperatingHours();

  // Monday, December 14, 2026, at 10:00 AM in the Philippines.
  const now = new Date('2026-12-14T02:00:00.000Z');

  assert.equal(isShopOpenNow(hours, now), true);
});

test('isShopOpenNow returns false before opening time', () => {
  const hours = createOperatingHours();

  // Monday at 7:59 AM in the Philippines.
  const now = new Date('2026-12-13T23:59:00.000Z');

  assert.equal(isShopOpenNow(hours, now), false);
});

test('isShopOpenNow returns false at closing time', () => {
  const hours = createOperatingHours();

  // Monday at 8:00 PM in the Philippines.
  const now = new Date('2026-12-14T12:00:00.000Z');

  assert.equal(isShopOpenNow(hours, now), false);
});

test('isShopOpenNow handles overnight operating hours', () => {
  const hours = createOperatingHours({
    1: {
      opensAt: '22:00',
      closesAt: '02:00',
    },
  });

  // Tuesday at 1:00 AM in the Philippines.
  const now = new Date('2026-12-14T17:00:00.000Z');

  assert.equal(isShopOpenNow(hours, now), true);
});

test('isShopOpenNow returns false when the schedule is incomplete', () => {
  const hours = createOperatingHours().slice(0, 6);

  const now = new Date('2026-12-14T02:00:00.000Z');

  assert.equal(isShopOpenNow(hours, now), false);
});

test('GET /api/shops returns laundry shops with correctly formatted data', async (t) => {
  const calls = [];

    const shopPool = {
      async execute(sql, params) {
        calls.push({ sql, params });

        if (/FROM laundry_shops/.test(sql)) {
          return [[
            createShopRow(),
            createShopRow({
              id: 2,
              name: 'Seoul Hanger Laundry Shop',
              services: '{"invalid":"format"}',
            }),
          ], []];
        }

        if (/FROM laundry_shop_services/.test(sql)) {
          return [[], []];
        }

        if (/FROM laundry_shop_hours/.test(sql)) {
          return [[], []];
        }

        if (/FROM laundry_shop_reviews/.test(sql)) {
          return [[
            {
              shop_id: 1,
              review_count: 2,
              average_rating: '4.8',
            },
          ], []];
        }

        throw new Error(`Unexpected SQL: ${sql}`);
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
      rating: 4.8,
      services: ['Self-Service', 'Full-Service'],
      price: 120,
      distance: 0.2,
      openUntil: '11 PM',
      image: 'https://example.com/laundry.jpg',
      address: 'Naga City, Camarines Sur',
      description: 'Sample laundry shop.',
      latitude: null,
      longitude: null,
      servicePricing: [
        {
          id: null,
          name: 'Self-Service',
          price: 120,
          unit: 'per load',
          displayOrder: 0,
        },
        {
          id: null,
          name: 'Full-Service',
          price: 120,
          unit: 'per load',
          displayOrder: 1,
        },
      ],
      operatingHours: [],
      reviewSummary: {
        averageRating: 4.8,
        reviewCount: 2,
      },
      isOpenNow: false,
    });

  assert.deepEqual(data.shops[1].services, []);
  assert.equal(data.shops[1].rating, null);
  assert.deepEqual(data.shops[1].servicePricing, []);
  assert.deepEqual(data.shops[1].operatingHours, []);
  assert.deepEqual(data.shops[1].reviewSummary, {
    averageRating: null,
    reviewCount: 0,
  });
  assert.equal(data.shops[1].isOpenNow, false);
  assert.match(calls[0].sql, /WHERE is_active = 1/);
});

test('GET /api/shops/claimable returns only active unowned shops', async (t) => {
  const calls = [];

  const shopPool = {
    async execute(sql, params) {
      calls.push({ sql, params });

      if (/FROM laundry_shops/.test(sql)) {
        return [[
          createShopRow({
            id: 5,
            name: 'Available Laundry Shop',
          }),
        ], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/claimable`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.shops.length, 1);
  assert.equal(data.shops[0].id, 5);
  assert.equal(data.shops[0].name, 'Available Laundry Shop');

  assert.match(calls[0].sql, /is_active\s*=\s*1/i);
  assert.match(calls[0].sql, /owner_user_id\s+IS\s+NULL/i);
  assert.deepEqual(calls[0].params ?? [], []);

  assert.equal(
    Object.hasOwn(data.shops[0], 'owner_user_id'),
    false,
  );
});

test('GET /api/shops/:id returns one laundry shop', async (t) => {
  const calls = [];

  const shopPool = {
    async execute(sql, params) {
      calls.push({ sql, params });

      if (/FROM laundry_shops/.test(sql)) {
        return [[createShopRow({
          id: 7,
          phone_number: '09123456789',
        })], []];
      }

      if (/FROM laundry_shop_services/.test(sql)) {
        return [[
          {
            id: 11,
            name: 'Self-Service',
            price: '120.00',
            price_unit: 'per load',
            display_order: 0,
          },
          {
            id: 12,
            name: 'Dry Cleaning',
            price: '250.00',
            price_unit: 'per item',
            display_order: 1,
          },
        ], []];
      }

      if (/FROM laundry_shop_hours/.test(sql)) {
        return [Array.from({ length: 7 }, (_, day) => ({
          day_of_week: day,
          opens_at: '08:00:00',
          closes_at: '20:00:00',
          is_closed: 0,
        })), []];
      }

      if (/COUNT\(\*\) AS review_count/.test(sql)) {
        return [[{
          review_count: 2,
          average_rating: '4.5',
        }], []];
      }

      if (/FROM laundry_shop_reviews/.test(sql)) {
        return [[{
          id: 21,
          reviewer_name: 'Test Customer',
          rating: 5,
          comment: 'Great laundry service!',
          created_at: '2026-12-14T08:00:00.000Z',
        }], []];
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await fetch(`${server.baseUrl}/7`);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.shop.id, 7);
  assert.equal(data.shop.name, 'Wash Your Problems');
  assert.equal(data.shop.rating, 4.5);
  assert.equal(data.shop.phone, '09123456789');

  assert.deepEqual(data.shop.services, [
    'Self-Service',
    'Dry Cleaning',
  ]);

  assert.deepEqual(data.shop.servicePricing, [
    {
      id: 11,
      name: 'Self-Service',
      price: 120,
      unit: 'per load',
      displayOrder: 0,
    },
    {
      id: 12,
      name: 'Dry Cleaning',
      price: 250,
      unit: 'per item',
      displayOrder: 1,
    },
  ]);

  assert.equal(data.shop.operatingHours.length, 7);
  assert.deepEqual(data.shop.reviewSummary, {
    averageRating: 4.5,
    reviewCount: 2,
  });

  assert.equal(data.shop.reviews.length, 1);
  assert.equal(data.shop.reviews[0].rating, 5);
  assert.equal(typeof data.shop.isOpenNow, 'boolean');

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

test('GET /api/shops/discover requires device coordinates', async (t) => {
  let fetchCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({ elements: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const shopPool = {
    async execute() {
      return [[], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await getJson(`${server.baseUrl}/discover`);
  const data = await response.json();

  assert.equal(response.status, 400);
  assert.match(data.error, /latitude/i);
  assert.equal(fetchCalls, 0);
});

test('GET /api/shops/discover parses node, way, and relation centers', async (t) => {
  let overpassQuery = '';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    overpassQuery = new URLSearchParams(options.body).get('data') || '';
    assert.match(String(url), /overpass/);

    return new Response(JSON.stringify({
      elements: [
        {
          type: 'node',
          id: 101,
          lat: 13.625848282,
          lon: 123.177001886,
          tags: {
          name: 'Naga Laundry',
          amenity: 'laundry',
          opening_hours: 'Mo-Su 08:00-20:00',
          },
        },
        {
          type: 'way',
          id: 202,
          center: { lat: 13.625848282, lon: 123.177001886 },
          tags: {
          name: 'Quick Wash',
          shop: 'laundry',
          self_service: 'yes',
          },
        },
        {
          type: 'relation',
          id: 303,
          center: { lat: 13.625848282, lon: 123.177001886 },
          tags: {
          name: 'Clean & Dry',
          shop: 'dry_cleaning',
          },
        },
        {
          type: 'node',
          id: 505,
          lat: 13.624365570000068,
          lon: 123.18488248100006,
          tags: {
              name: 'Boundary Laundry',
              amenity: 'laundry',
          },
        },
        {
          type: 'node',
          id: 404,
          lat: 13.700195,
          lon: 123.486206,
          tags: {
          name: 'Goa Laundry',
          amenity: 'laundry',
          },
        },
        ],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const shopPool = {
    async execute() {
      return [[], []];
    },
  };

  const server = await createTestServer(shopPool);
  t.after(() => server.close());

  const response = await getJson(
    `${server.baseUrl}/discover?lat=13.625848282&lon=123.177001886&radius=25000`
  );
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.shops.length, 4);
  assert.equal(data.shops[0].id, 'osm-node-101');
  assert.deepEqual(data.shops[1].services, ['Self-Service', 'Laundry']);
  assert.deepEqual(data.shops[2].services, ['Dry Cleaning']);
  assert.match(overpassQuery, /nwr/);
  assert.match(overpassQuery, /out center tags/);
  // Ensure the Overpass bounding-box syntax has no duplicated parentheses.
  assert.doesNotMatch(overpassQuery, /\(\(/);
  assert.doesNotMatch(overpassQuery, /\)\)/);

  // Overpass should search within Naga City's bounding box.
  assert.match(overpassQuery, /13\.602722035000056/);
  assert.match(overpassQuery, /123\.17385241300008/);
  assert.match(overpassQuery, /13\.674360222000074/);
  assert.match(overpassQuery, /123\.3764742400001/);

  // Shops outside Naga City must not be returned.
  assert.equal(
    data.shops.some((shop) => shop.id === 'osm-node-404'),
    false
  );

  // Shops exactly on Naga City's boundary should be accepted.
  assert.equal(
    data.shops.some((shop) => shop.id === 'osm-node-505'),
    true
  );

  // A smaller radius should exclude shops farther than 500 meters.
  const nearbyResponse = await getJson(
  `${server.baseUrl}/discover?lat=13.625848282&lon=123.177001886&radius=500`
  );
  const nearbyData = await nearbyResponse.json();

  assert.equal(nearbyResponse.status, 200);
  assert.equal(nearbyData.shops.length, 3);
  assert.equal(
  nearbyData.shops.some((shop) => shop.id === 'osm-node-505'),
  false
  );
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
