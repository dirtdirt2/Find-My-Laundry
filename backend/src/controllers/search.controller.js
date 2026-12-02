import { searchShops } from '../services/search.service.js';

export async function search(req, res, next) {
  try {
    const shops = await searchShops({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      sort: req.query.sort === 'rating' ? 'rating' : 'distance',
    });

    return res.json({ count: shops.length, shops });
  } catch (error) {
    return next(error);
  }
}
