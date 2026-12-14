
import { Router } from 'express';

function toReviewDto(row) {
  const isVisible = Boolean(row.is_visible);

  return {
    id: Number(row.id),
    reviewerName: row.reviewer_name,
    rating: Number(row.rating),
    comment: row.comment,
    createdAt: row.created_at,
    isVisible,
    status: isVisible ? 'published' : 'pending',
  };
}

function parseShopId(value) {
  if (!/^[1-9]\d*$/.test(value)) return null;

  const shopId = Number(value);
  return Number.isSafeInteger(shopId) ? shopId : null;
}

function validateReview(body) {
  if (!Number.isInteger(body?.rating) || body.rating < 1 || body.rating > 5) {
    return 'Rating must be a whole number from 1 to 5.';
  }

  if (typeof body.comment !== 'string') {
    return 'A review comment is required.';
  }

  const comment = body.comment.trim();
  if (!comment || comment.length > 2000) {
    return 'Review comments must be between 1 and 2000 characters.';
  }

  return null;
}

export function createReviewRouter({ pool, requireAuth }) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  if (typeof requireAuth !== 'function') {
    throw new TypeError('An authentication middleware function is required.');
  }

  const router = Router();

  router.get('/:shopId/reviews/mine', requireAuth, async (req, res, next) => {
    const shopId = parseShopId(req.params.shopId);
    if (shopId === null) {
      return res.status(400).json({ error: 'Shop ID must be a positive integer.' });
    }

    try {
      const [rows] = await pool.execute(`
        SELECT id, reviewer_name, rating, comment, created_at, is_visible
        FROM laundry_shop_reviews
        WHERE shop_id = ? AND reviewer_id = ?
        LIMIT 1
      `, [shopId, req.user.id]);

      if (rows.length === 0) {
        return res.status(404).json({ error: 'You have not reviewed this shop.' });
      }

      return res.json({ review: toReviewDto(rows[0]) });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/:shopId/reviews', requireAuth, async (req, res, next) => {
    const shopId = parseShopId(req.params.shopId);
    if (shopId === null) {
      return res.status(400).json({ error: 'Shop ID must be a positive integer.' });
    }

    const validationError = validateReview(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    const comment = req.body.comment.trim();

    try {
      const [shopRows] = await pool.execute(`
        SELECT id
        FROM laundry_shops
        WHERE id = ? AND is_active = 1
        LIMIT 1
      `, [shopId]);

      if (shopRows.length === 0) {
        return res.status(404).json({ error: 'Laundry shop not found.' });
      }

      const [userRows] = await pool.execute(`
        SELECT full_name
        FROM users
        WHERE id = ?
        LIMIT 1
      `, [req.user.id]);

      if (userRows.length === 0) {
        return res.status(404).json({ error: 'User account not found.' });
      }

      await pool.execute(`
        INSERT INTO laundry_shop_reviews (
          shop_id, reviewer_id, reviewer_name, rating, comment, is_visible
        )
        VALUES (?, ?, ?, ?, ?, 0)
      `, [
        shopId,
        req.user.id,
        userRows[0].full_name,
        req.body.rating,
        comment,
      ]);

      const [reviewRows] = await pool.execute(`
        SELECT id, reviewer_name, rating, comment, created_at, is_visible
        FROM laundry_shop_reviews
        WHERE shop_id = ? AND reviewer_id = ?
        LIMIT 1
      `, [shopId, req.user.id]);

      if (reviewRows.length === 0) {
        return res.status(404).json({ error: 'Your review could not be found.' });
      }

      return res.status(201).json({ review: toReviewDto(reviewRows[0]) });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
          error: 'You have already reviewed this laundry shop.',
        });
      }

      return next(error);
    }
  });

  router.put('/:shopId/reviews/mine', requireAuth, async (req, res, next) => {
    const shopId = parseShopId(req.params.shopId);
    if (shopId === null) {
      return res.status(400).json({ error: 'Shop ID must be a positive integer.' });
    }

    const validationError = validateReview(req.body);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    try {
      await pool.execute(`
        UPDATE laundry_shop_reviews
        SET rating = ?, comment = ?, is_visible = 0
        WHERE shop_id = ? AND reviewer_id = ?
      `, [
        req.body.rating,
        req.body.comment.trim(),
        shopId,
        req.user.id,
      ]);

      const [rows] = await pool.execute(`
        SELECT id, reviewer_name, rating, comment, created_at, is_visible
        FROM laundry_shop_reviews
        WHERE shop_id = ? AND reviewer_id = ?
        LIMIT 1
      `, [shopId, req.user.id]);

      if (rows.length === 0) {
        return res.status(404).json({ error: 'Your review was not found.' });
      }

      return res.json({ review: toReviewDto(rows[0]) });
    } catch (error) {
      return next(error);
    }
  });

  router.delete('/:shopId/reviews/mine', requireAuth, async (req, res, next) => {
    const shopId = parseShopId(req.params.shopId);
    if (shopId === null) {
      return res.status(400).json({ error: 'Shop ID must be a positive integer.' });
    }

    try {
      const [result] = await pool.execute(`
        DELETE FROM laundry_shop_reviews
        WHERE shop_id = ? AND reviewer_id = ?
      `, [shopId, req.user.id]);

      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Your review was not found.' });
      }

      return res.status(204).end();
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

export default createReviewRouter;
