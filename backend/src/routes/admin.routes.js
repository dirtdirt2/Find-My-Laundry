import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';

const SERVICES = ['Self-Service', 'Full-Service', 'Dry Cleaning'];

function readShop(body = {}) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const coord = (value) => (value === '' || value == null ? null : Number(value));
  const shop = {
    name: text(body.name, 150),
    address: text(body.address, 255),
    price: Number(body.price),
    distance: Number(body.distance || 0),
    open_until: text(body.openUntil, 40),
    image_url: text(body.image, 1000),
    latitude: coord(body.latitude),
    longitude: coord(body.longitude),
    description: text(body.description, 2000),
    services: JSON.stringify(SERVICES.filter((s) => Array.isArray(body.services) && body.services.includes(s))),
    is_active: body.isActive === false ? 0 : 1,
  };
  const inRange = (value, max) => value === null || Math.abs(value) <= max;
  if (!shop.name) return { error: 'Shop name is required.' };
  if (!(shop.price >= 0 && shop.price < 1e8 && shop.distance >= 0 && shop.distance < 1e5)) {
    return { error: 'Price and distance must be positive numbers.' };
  }
  if (!inRange(shop.latitude, 90) || !inRange(shop.longitude, 180)) return { error: 'Check the latitude and longitude.' };
  if (shop.image_url && !/^https?:\/\//i.test(shop.image_url)) return { error: 'Photo link must start with http or https.' };
  return { shop };
}

export function createAdminRouter(pool) {
  const router = Router();
  const run = async (res, sql, values) => {
    const [result] = await pool.execute(sql, values);
    if (!result.affectedRows) return res.status(404).json({ error: 'Not found.' });
    return res.json({ ok: true });
  };

  router.use(requireAuth, async (req, res, next) => {
    const [rows] = await pool.execute('SELECT is_admin FROM users WHERE id = ?', [req.user.id]);
    if (!rows[0]?.is_admin) return res.status(403).json({ error: 'Admin access only.' });
    return next();
  });

  router.get('/shops', async (_req, res) => {
    const [rows] = await pool.query(`SELECT id, name, address, price, distance, rating, description, services,
      latitude, longitude, open_until AS openUntil, image_url AS image, is_active AS isActive
      FROM laundry_shops ORDER BY name`);
    res.json({ shops: rows.map((row) => ({
      ...row,
      price: Number(row.price),
      distance: Number(row.distance),
      isActive: Boolean(row.isActive),
      services: typeof row.services === 'string' ? JSON.parse(row.services) : row.services,
    })) });
  });

  router.post('/shops', async (req, res) => {
    const { shop, error } = readShop(req.body);
    if (error) return res.status(400).json({ error });
    const keys = Object.keys(shop);
    const [result] = await pool.execute(
      `INSERT INTO laundry_shops (${keys}) VALUES (${keys.map(() => '?')})`, Object.values(shop));
    return res.status(201).json({ id: result.insertId });
  });

  router.put('/shops/:id', (req, res) => {
    const { shop, error } = readShop(req.body);
    if (error) return res.status(400).json({ error });
    const sets = Object.keys(shop).map((key) => `${key} = ?`);
    return run(res, `UPDATE laundry_shops SET ${sets} WHERE id = ?`, [...Object.values(shop), req.params.id]);
  });

  router.patch('/shops/:id/visibility', (req, res) => run(res,
    'UPDATE laundry_shops SET is_active = ? WHERE id = ?', [req.body?.isActive ? 1 : 0, req.params.id]));
  router.delete('/shops/:id', (req, res) => run(res, 'DELETE FROM laundry_shops WHERE id = ?', [req.params.id]));

  router.get('/reviews', async (_req, res) => {
    const [reviews] = await pool.query(`SELECT r.id, r.author_name AS authorName, r.rating, r.comment, r.status,
      s.name AS shopName FROM reviews r JOIN laundry_shops s ON s.id = r.shop_id ORDER BY r.created_at DESC`);
    res.json({ reviews });
  });
  router.patch('/reviews/:id', (req, res) => run(res, 'UPDATE reviews SET status = ? WHERE id = ?',
    [req.body?.status === 'published' ? 'published' : 'pending', req.params.id]));
  router.delete('/reviews/:id', (req, res) => run(res, 'DELETE FROM reviews WHERE id = ?', [req.params.id]));

  return router;
}
