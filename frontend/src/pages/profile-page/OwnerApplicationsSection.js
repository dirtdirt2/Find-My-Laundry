
export const DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const INITIAL_SHOP = {
  name: '',
  address: '',
  price: '',
  distance: '0',
  openUntil: '',
  image: '',
  latitude: '',
  longitude: '',
  phoneNumber: '',
  description: '',
};

export const INITIAL_HOURS = DAYS.map((_, dayOfWeek) => ({
  dayOfWeek,
  opensAt: '09:00',
  closesAt: '18:00',
  isClosed: false,
}));

export const INITIAL_SERVICES = [
  { name: '', price: '', priceUnit: 'per load' },
];

export const STATUS_LABELS = {
  pending: 'Pending',
  under_review: 'Under review',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export function formatDate(value) {
  if (!value) return 'Not available';

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
}

export function validateOwnerApplication({
  applicationType,
  shop,
  services,
  shopId,
  documents,
}) {
  if (documents.length < 1 || documents.length > 5) {
    return 'Please attach between one and five supporting documents.';
  }

  if (applicationType === 'claim_existing' && !shopId) {
    return 'Please select the laundry shop you want to claim.';
  }

  if (applicationType === 'new_shop') {
    if (!shop.name.trim() || !shop.address.trim() || shop.price === '') {
      return 'Please provide the shop name, address, and starting price.';
    }

    const price = Number(shop.price);

    if (!Number.isFinite(price) || price < 0 || price >= 1e8) {
      return 'Please enter a valid non-negative starting price.';
    }

    if (
      shop.phoneNumber.trim()
      && !/^\d{11}$/.test(shop.phoneNumber.trim())
    ) {
      return 'Phone number must contain exactly 11 digits.';
    }

    if (
      (shop.latitude === '') !== (shop.longitude === '')
    ) {
      return 'Please provide both latitude and longitude, or leave both empty.';
    }

    if (services.some((service) => (
      !service.name.trim()
      || service.price === ''
      || !Number.isFinite(Number(service.price))
      || Number(service.price) < 0
      || Number(service.price) >= 1e8
    ))) {
      return 'Please provide a valid name and price for every service.';
    }
  }

  return '';
}
