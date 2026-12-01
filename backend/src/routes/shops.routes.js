import { Router } from 'express';

function parseServices(value) {
  if (Array.isArray(value)) return value;

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return [];
}

function toShopDto(row) {
  return {
    id: Number(row.id),
    name: row.name,
    rating: Number(row.rating),
    services: parseServices(row.services),
    price: Number(row.price),
    distance: Number(row.distance),
    openUntil: row.open_until,
    image: row.image_url,
    address: row.address,
    description: row.description,
  };
}

export function createShopRouter(shopPool) {
  if (!shopPool || typeof shopPool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const [rows] = await shopPool.execute(`
        SELECT id, name, rating, services, price, distance,
          open_until, image_url, address, description
        FROM laundry_shops
        WHERE is_active = 1
        ORDER BY id ASC
      `);

      return res.json({ shops: rows.map(toShopDto) });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1) {
      return res.status(400).json({
        error: 'Shop ID must be a positive integer.',
      });
    }

    try {
      const [rows] = await shopPool.execute(`
        SELECT id, name, rating, services, price, distance,
          open_until, image_url, address, phone_number, description
        FROM laundry_shops
        WHERE id = ? AND is_active = 1
        LIMIT 1
      `, [id]);

      if (rows.length === 0) {
        return res.status(404).json({
          error: 'Laundry shop not found.',
        });
      }

      const shopId = rows[0].id;
      const [
        [serviceRows],
        [hoursRows],
        [reviewSummaryRows],
        [reviewRows],
      ] = await Promise.all([
        shopPool.execute(`
          SELECT id, name, price, price_unit
          FROM laundry_shop_services
          WHERE shop_id = ? AND is_active = 1
          ORDER BY display_order ASC, id ASC
        `, [shopId]),
        shopPool.execute(`
          SELECT day_of_week, opens_at, closes_at, is_closed
          FROM laundry_shop_hours
          WHERE shop_id = ?
          ORDER BY day_of_week ASC
        `, [shopId]),
        shopPool.execute(`
          SELECT COUNT(*) AS review_count, AVG(rating) AS average_rating
          FROM laundry_shop_reviews
          WHERE shop_id = ? AND is_visible = 1
        `, [shopId]),
        shopPool.execute(`
          SELECT id, reviewer_name, rating, comment, created_at
          FROM laundry_shop_reviews
          WHERE shop_id = ? AND is_visible = 1
          ORDER BY created_at DESC, id DESC
          LIMIT 10
        `, [shopId]),
      ]);

      const reviewSummary = reviewSummaryRows[0];
      const averageRating = reviewSummary.average_rating === null
        ? null
        : Number(Number(reviewSummary.average_rating).toFixed(1));
      return res.json({
        shop: {
          ...toShopDto(rows[0]),
          rating: averageRating,
          phone: rows[0].phone_number,
          servicePricing: serviceRows.map(toServicePriceDto),
          operatingHours: hoursRows.map(toOperatingHoursDto),
          reviewSummary: {
            averageRating,
            reviewCount: Number(reviewSummary.review_count),
          },
          reviews: reviewRows.map(toReviewDto),
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toServicePriceDto(row) {
  return {
    id: Number(row.id),
    name: row.name,
    price: Number(row.price),
    unit: row.price_unit,
  };
}

function toOperatingHoursDto(row) {
  return {
    dayOfWeek: Number(row.day_of_week),
    day: weekdays[Number(row.day_of_week)],
    opensAt: row.opens_at ? String(row.opens_at).slice(0, 5) : null,
    closesAt: row.closes_at ? String(row.closes_at).slice(0, 5) : null,
    isClosed: Number(row.is_closed) === 1,
  };
}

function toReviewDto(row) {
  return {
    id: Number(row.id),
    reviewerName: row.reviewer_name,
    rating: Number(row.rating),
    comment: row.comment,
    createdAt: row.created_at,
  };
}

export default createShopRouter;
