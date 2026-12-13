import { Router } from 'express';

const ORDER_STATUSES = new Set([
  'pending',
  'washing',
  'ready_for_pickup',
]);

function toOrderDto(row) {
  return {
    id: String(row.id),
    orderNumber: row.order_number,
    status: row.status,
    shopName: row.shop_name,
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
  };
}

function parseOrderId(value) {
  if (!/^[1-9]\d*$/.test(value)) return null;
  return value;
}

function parseShopId(value) {
  if (!/^[1-9]\d*$/.test(value)) return null;

  const shopId = Number(value);
  return Number.isSafeInteger(shopId) ? shopId : null;
}

function isUuid(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function createOrdersRouter({ pool, requireAuth }) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  if (typeof requireAuth !== 'function') {
    throw new TypeError('An authentication middleware function is required.');
  }

  const router = Router();

  router.post('/', requireAuth, async (req, res, next) => {
    const shopId = parseShopId(String(req.body?.shopId ?? ''));
    const customerId = req.body?.customerId;
    const orderNumber = typeof req.body?.orderNumber === 'string'
      ? req.body.orderNumber.trim()
      : '';

    if (shopId === null || !isUuid(customerId)) {
      return res.status(400).json({
        error: 'A valid shop ID and customer ID are required.',
      });
    }

    if (!orderNumber || orderNumber.length > 32) {
      return res.status(400).json({
        error: 'Order number must be between 1 and 32 characters.',
      });
    }

    try {
      const [shopRows] = await pool.execute(`
        SELECT s.id, s.owner_user_id, u.account_role
        FROM laundry_shops AS s
        INNER JOIN users AS u ON u.id = ?
        WHERE s.id = ? AND s.is_active = 1
        LIMIT 1
      `, [req.user.id, shopId]);

      if (shopRows.length === 0) {
        return res.status(404).json({ error: 'Laundry shop not found.' });
      }

      const isAdmin = shopRows[0].account_role === 'admin';
      const isShopOwner = shopRows[0].account_role === 'shop_owner'
        && shopRows[0].owner_user_id === req.user.id;

      if (!isAdmin && !isShopOwner) {
        return res.status(403).json({
          error: 'Only this shop owner or an administrator can create orders.',
        });
      }

      const [customerRows] = await pool.execute(`
        SELECT id
        FROM users
        WHERE id = ? AND email_verified = 1
        LIMIT 1
      `, [customerId]);

      if (customerRows.length === 0) {
        return res.status(404).json({ error: 'Customer account not found.' });
      }

      const [result] = await pool.execute(`
        INSERT INTO laundry_orders (order_number, customer_id, shop_id)
        VALUES (?, ?, ?)
      `, [orderNumber, customerId, shopId]);

      const [orderRows] = await pool.execute(`
        SELECT o.id, o.order_number, o.status, o.submitted_at, o.updated_at,
          s.name AS shop_name
        FROM laundry_orders AS o
        INNER JOIN laundry_shops AS s ON s.id = o.shop_id
        WHERE o.id = ?
        LIMIT 1
      `, [result.insertId]);

      if (orderRows.length === 0) {
        return res.status(404).json({ error: 'Laundry order could not be found.' });
      }

      return res.status(201).json({ order: toOrderDto(orderRows[0]) });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: 'That order number is already in use.' });
      }
      return next(error);
    }
  });

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const [rows] = await pool.execute(`
        SELECT o.id, o.order_number, o.status, o.submitted_at, o.updated_at,
          s.name AS shop_name
        FROM laundry_orders AS o
        INNER JOIN laundry_shops AS s ON s.id = o.shop_id
        WHERE o.customer_id = ?
        ORDER BY o.submitted_at DESC, o.id DESC
      `, [req.user.id]);

      return res.json({ orders: rows.map(toOrderDto) });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:orderId/status', requireAuth, async (req, res, next) => {
    const orderId = parseOrderId(req.params.orderId);
    if (orderId === null) {
      return res.status(400).json({ error: 'Order ID must be a positive integer.' });
    }

    const status = req.body?.status;
    if (typeof status !== 'string' || !ORDER_STATUSES.has(status)) {
      return res.status(400).json({
        error: 'Status must be pending, washing, or ready_for_pickup.',
      });
    }

    try {
      const [rows] = await pool.execute(`
        SELECT o.id, s.owner_user_id, u.account_role
        FROM laundry_orders AS o
        INNER JOIN laundry_shops AS s ON s.id = o.shop_id
        INNER JOIN users AS u ON u.id = ?
        WHERE o.id = ?
        LIMIT 1
      `, [req.user.id, orderId]);

      if (rows.length === 0) {
        return res.status(404).json({ error: 'Laundry order not found.' });
      }

      const isAdmin = rows[0].account_role === 'admin';
      const isShopOwner = rows[0].account_role === 'shop_owner'
        && rows[0].owner_user_id === req.user.id;

      if (!isAdmin && !isShopOwner) {
        return res.status(403).json({
          error: 'Only this shop owner or an administrator can update order status.',
        });
      }

      await pool.execute(`
        UPDATE laundry_orders
        SET status = ?, updated_at = UTC_TIMESTAMP(3)
        WHERE id = ?
      `, [status, orderId]);

      const [updatedRows] = await pool.execute(`
        SELECT o.id, o.order_number, o.status, o.submitted_at, o.updated_at,
          s.name AS shop_name
        FROM laundry_orders AS o
        INNER JOIN laundry_shops AS s ON s.id = o.shop_id
        WHERE o.id = ?
        LIMIT 1
      `, [orderId]);

      if (updatedRows.length === 0) {
        return res.status(404).json({ error: 'Laundry order not found.' });
      }

      return res.json({ order: toOrderDto(updatedRows[0]) });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

export default createOrdersRouter;
