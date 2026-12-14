export const LAUNDRY_CATEGORIES = [
  'All',
  'Full-Service',
  'Self-Service',
  'Open Now',
];

export function filterLaundryShops(shops, activeCategory, searchQuery) {
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  return shops.filter((shop) => {
    const matchesCategory =
      activeCategory === 'All' ||
      (activeCategory === 'Open Now' && shop.isOpenNow === true) ||
      (activeCategory !== 'Open Now' &&
        shop.services.includes(activeCategory));

    const matchesSearch = shop.name
      .toLowerCase()
      .includes(normalizedSearchQuery);

    return matchesCategory && matchesSearch;
  });
}
