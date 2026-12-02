import { findShops } from '../models/search.model.js';

const GENERIC_TERMS = ['laundry shops', 'laundry', 'shops'];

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

export async function searchShops({ q = '', sort = 'distance' }) {
  const term = q.trim().toLowerCase().slice(0, 100);
  const isGeneric = term === '' || GENERIC_TERMS.includes(term);

  const rows = await findShops({ term: isGeneric ? '' : term, sort });
  return rows.map(toShopDto);
}
