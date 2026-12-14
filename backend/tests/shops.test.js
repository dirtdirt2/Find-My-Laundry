import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = '3306';
process.env.DB_USER = 'test';
process.env.DB_PASSWORD = '';
process.env.DB_NAME = 'test';

const [{ default: express }, { pool }, { createShopRouter }] = await Promise.all([
  import('express'),
  import('../src/db/pool.js'),
  import('../src/routes/shops.routes.js'),
]);

test('GET /api/shops/:id returns shop details from the database', async (t) => {
  let shopExists = true;
  let reviewsExist = true;
  const originalExecute = pool.execute;
  pool.execute = async (sql) => {
    if (sql.includes('FROM laundry_shops')) {
      return [shopExists ? [{
        id: 7,
        name: 'Fresh Fold',
        rating: '4.8',
        services: '["Wash","Dry"]',
        price: '35.00',
        distance: '1.20',
        open_until: '8 PM',
        image_url: '/shop.jpg',
        address: 'Naga City',
        phone_number: '+639123456789',
        description: 'Laundry and drying.',
      }] : [], []];
    }
    if (sql.includes('FROM laundry_shop_services')) {
      return [[{
        id: 3,
        name: 'Wash per kg',
        price: '35.00',
        price_unit: 'kg',
        display_order: 0,
      }], []];
    }
    if (sql.includes('FROM laundry_shop_hours')) {
      return [[{
        day_of_week: 1,
        opens_at: '08:00:00',
        closes_at: '20:00:00',
        is_closed: '0',
      }], []];
    }
    if (sql.includes('AVG(rating)')) {
      return [[{
        review_count: reviewsExist ? 1 : 0,
        average_rating: reviewsExist ? '5.0' : null,
      }], []];
    }
    if (sql.includes('FROM laundry_shop_reviews')) {
      return [reviewsExist ? [{
        id: 11,
        reviewer_name: 'Jamie',
        rating: 5,
        comment: 'Great service.',
        created_at: '2026-11-30T12:00:00.000Z',
      }] : [], []];
    }
    throw new Error(`Unexpected shop query: ${sql}`);
  };

  const app = express();
  app.use('/api/shops', createShopRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  t.after(async () => {
    pool.execute = originalExecute;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}/api/shops`;
  const invalidResponse = await fetch(`${baseUrl}/invalid`);
  assert.equal(invalidResponse.status, 400);

  const response = await fetch(`${baseUrl}/7`);
  assert.equal(response.status, 200);
  const { shop } = await response.json();
  assert.equal(shop.name, 'Fresh Fold');
  assert.equal(shop.rating, 5);
  assert.equal(shop.phone, '+639123456789');
  assert.deepEqual(shop.servicePricing, [{
    id: 3,
    name: 'Wash per kg',
    price: 35,
    unit: 'kg',
    displayOrder: 0,
  }]);
  assert.deepEqual(shop.operatingHours, [{
    dayOfWeek: 1,
    day: 'Monday',
    opensAt: '08:00',
    closesAt: '20:00',
    isClosed: false,
  }]);
  assert.deepEqual(shop.reviewSummary, { averageRating: 5, reviewCount: 1 });
  assert.equal(shop.reviews[0].reviewerName, 'Jamie');

  reviewsExist = false;
  const noReviewsResponse = await fetch(`${baseUrl}/7`);
  const { shop: shopWithoutReviews } = await noReviewsResponse.json();
  assert.equal(shopWithoutReviews.rating, null);
  assert.deepEqual(shopWithoutReviews.reviewSummary, { averageRating: null, reviewCount: 0 });
  assert.deepEqual(shopWithoutReviews.reviews, []);

  shopExists = false;
  const missingResponse = await fetch(`${baseUrl}/8`);
  assert.equal(missingResponse.status, 404);
});
