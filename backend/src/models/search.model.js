import { pool } from '../db/pool.js';

const SORTS = {
  distance: 'distance ASC, rating DESC, id ASC',
  rating: 'rating DESC, distance ASC, id ASC',
};

const escapeLike = (text) => text.replace(/[\\%_]/g, '\\$&');

export async function findShops({ term, sort }) {
  const where = ['is_active = 1'];
  const params = [];

  if (term) {
    where.push('name LIKE ?');
    params.push(`%${escapeLike(term)}%`);
  }

  const [rows] = await pool.execute(
    `
    SELECT id, name, rating, services, price, distance,
      open_until, image_url, address, description
    FROM laundry_shops
    WHERE ${where.join(' AND ')}
    ORDER BY ${SORTS[sort] || SORTS.distance}
  `,
    params
  );

  return rows;
}
