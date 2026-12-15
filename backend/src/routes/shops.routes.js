import { Router } from 'express';
import {
  isInsideNagaCity,
  NAGA_CITY_BOUNDS,
} from '../utils/naga-city-boundary.js';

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
    latitude: row.latitude == null ? null : Number(row.latitude),
    longitude: row.longitude == null ? null : Number(row.longitude),
  };
}

export function createShopRouter(shopPool) {
  if (!shopPool || typeof shopPool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  const router = Router();


  router.get('/discover', async (req, res, next) => {
    const latitude = req.query.lat == null ? NaN : Number(req.query.lat);
    const longitude = req.query.lon == null ? NaN : Number(req.query.lon);
    const radius = req.query.radius == null ? 25000 : Number(req.query.radius);

    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180 ||
      !Number.isFinite(radius) ||
      radius < 500 ||
      radius > 100000
    ) {
      return res.status(400).json({
        error: "A valid latitude, longitude, and radius are required.",
      });
    }
    const cityBounds =
      `(${NAGA_CITY_BOUNDS.south},${NAGA_CITY_BOUNDS.west},` +
      `${NAGA_CITY_BOUNDS.north},${NAGA_CITY_BOUNDS.east})`;
    const query = `[out:json][timeout:30];
(
  nwr["amenity"="laundry"]${cityBounds};
  nwr["shop"="laundry"]${cityBounds};
  nwr["shop"="dry_cleaning"]${cityBounds};
  nwr["craft"="laundry"]${cityBounds};
  nwr["craft"="dry_cleaning"]${cityBounds};
  nwr["laundry"="yes"]${cityBounds};
  nwr["name"~"laundry",i]${cityBounds};
  nwr["name"~"laundromat",i]${cityBounds};
);
out center tags;`;

    try {
      const apiKey = process.env.OVERPASS_API_KEY;

      const endpoints = [
        ...(apiKey
          ? [`https://api.overpass.ch/v1/${encodeURIComponent(apiKey)}/interpreter`]
          : []),

        'https://overpass.private.coffee/api/interpreter',
        'https://overpass-api.de/api/interpreter',
        'https://maps.vk.com/osm/tools/overpass/api/interpreter',
      ];
      let data = null;
      let lastError = null;

      for (const endpoint of endpoints) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': 'FindMyLaundry/1.0',
            },
            body: new URLSearchParams({ data: query }),
            signal: AbortSignal.timeout(30000),
          });

          if (!response.ok) {
            lastError = new Error(`Overpass returned HTTP ${response.status}.`);
            continue;
          }

          const responseText = await response.text();

          try {
            data = JSON.parse(responseText);
          } catch {
            const contentType = response.headers.get('content-type');

            throw new Error(
              `Overpass returned non-JSON data. ` +
              `Content-Type: ${contentType}. ` +
              `Response: ${responseText.slice(0, 3000)}`
            );
          }
          break;
        } catch (error) {
          lastError = error;
          if (process.env.NODE_ENV !== 'production') {
            console.warn('[shops/discover] Overpass endpoint failed:', endpoint, error.message);
          }
        }
      }

      if (!data) {
        throw Object.assign(
          new Error('Unable to retrieve laundry shops from OpenStreetMap.'),
          { status: 502, cause: lastError },
        );
      }

      const haversineKm = (lat1, lon1, lat2, lon2) => {
        const toRadians = (degrees) => degrees * Math.PI / 180;
        const earthRadiusKm = 6371;
        const latitudeDelta = toRadians(lat2 - lat1);
        const longitudeDelta = toRadians(lon2 - lon1);
        const a =
          Math.sin(latitudeDelta / 2) ** 2 +
          Math.cos(toRadians(lat1)) *
          Math.cos(toRadians(lat2)) *
          Math.sin(longitudeDelta / 2) ** 2;
        return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      };

      const shops = (data.elements || [])
        .filter((element) => {
          const tags = element.tags || {};
          const name = `${tags.name || ''} ${tags.brand || ''}`;
          const explicitLaundryTag =
            tags.amenity === 'laundry' ||
            tags.shop === 'laundry' ||
            tags.shop === 'dry_cleaning' ||
            tags.craft === 'laundry' ||
            tags.craft === 'dry_cleaning' ||
            tags.laundry === 'yes';

          return explicitLaundryTag || /laundry|laundromat/i.test(name);
        })
        .map((element) => {
          const tags = element.tags || {};
          const shopLatitude = element.lat ?? element.center?.lat;
          const shopLongitude = element.lon ?? element.center?.lon;
          const numericLatitude = Number(shopLatitude);
          const numericLongitude = Number(shopLongitude);
          const name = tags.name || tags.brand || 'Unnamed laundry shop';
          const services = [];

          if (tags.self_service === 'yes') services.push('Self-Service');
          if (
            tags.amenity === 'laundry' ||
            tags.shop === 'laundry' ||
            tags.craft === 'laundry' ||
            tags.laundry === 'yes'
          ) services.push('Laundry');
          if (
            tags.shop === 'dry_cleaning' ||
            tags.craft === 'dry_cleaning'
          ) services.push('Dry Cleaning');

          return {
            id: `osm-${element.type}-${element.id}`,
            name,
            address: tags['addr:full'] || [
              tags['addr:street'],
              tags['addr:city'],
            ].filter(Boolean).join(', ') || 'Address unavailable',
            latitude: numericLatitude,
            longitude: numericLongitude,
            services,
            rating: null,
            distance: Number.isFinite(numericLatitude) && Number.isFinite(numericLongitude)
              ? Number(haversineKm(latitude, longitude, numericLatitude, numericLongitude).toFixed(2))
              : null,
            price: null,
            openUntil: tags.opening_hours || null,
            openingHours: tags.opening_hours || null,
            source: 'OpenStreetMap',
          };
        })
        .filter((shop) =>
          Number.isFinite(shop.latitude) &&
          Number.isFinite(shop.longitude)
        )
        .filter((shop) =>
          isInsideNagaCity(shop.latitude, shop.longitude)
        )
        .filter((shop) =>
          shop.distance !== null &&
          shop.distance <= radius / 1000
        )
        .filter((shop, index, all) =>
          all.findIndex((candidate) =>
            candidate.id === shop.id
          ) === index
        )
        .sort((first, second) => (first.distance ?? Infinity) - (second.distance ?? Infinity));

      if (process.env.NODE_ENV !== 'production') {
        console.info(
          '[shops/discover] Located',
          shops.length,
          'laundry-related OSM results within',
          radius,
          'meters of',
          { lat: latitude, lon: longitude },
        );
      }

      return res.json({ shops });
    } catch (error) {
      return next(error);
    }
  });


  router.get('/', async (_req, res, next) => {
    try {
      const [rows] = await shopPool.execute(`
        SELECT id, name, rating, services, price, distance,
          open_until, image_url, address, phone_number,
          latitude, longitude, description
        FROM laundry_shops
        WHERE is_active = 1
        ORDER BY id ASC
      `);

      if (rows.length === 0) {
        return res.json({ shops: [] });
      }

      const shopIds = rows.map((row) => row.id);
      const placeholders = shopIds.map(() => '?').join(', ');

      const [
        [serviceRows],
        [hoursRows],
        [reviewSummaryRows],
      ] = await Promise.all([
        shopPool.execute(`
          SELECT id, shop_id, name, price, price_unit
          FROM laundry_shop_services
          WHERE shop_id IN (${placeholders}) AND is_active = 1
          ORDER BY shop_id ASC, display_order ASC, id ASC
        `, shopIds),

        shopPool.execute(`
          SELECT shop_id, day_of_week, opens_at, closes_at, is_closed
          FROM laundry_shop_hours
          WHERE shop_id IN (${placeholders})
          ORDER BY shop_id ASC, day_of_week ASC
        `, shopIds),

        shopPool.execute(`
          SELECT shop_id,
            COUNT(*) AS review_count,
            AVG(rating) AS average_rating
          FROM laundry_shop_reviews
          WHERE shop_id IN (${placeholders}) AND is_visible = 1
          GROUP BY shop_id
        `, shopIds),
      ]);

      const servicesByShop = new Map();
      const hoursByShop = new Map();
      const reviewsByShop = new Map();

      for (const service of serviceRows) {
        const shopId = Number(service.shop_id);

        if (!servicesByShop.has(shopId)) {
          servicesByShop.set(shopId, []);
        }

        servicesByShop.get(shopId).push(toServicePriceDto(service));
      }

      for (const hours of hoursRows) {
        const shopId = Number(hours.shop_id);

        if (!hoursByShop.has(shopId)) {
          hoursByShop.set(shopId, []);
        }

        hoursByShop.get(shopId).push(toOperatingHoursDto(hours));
      }

      for (const review of reviewSummaryRows) {
        reviewsByShop.set(Number(review.shop_id), {
          averageRating: review.average_rating === null
            ? null
            : Number(Number(review.average_rating).toFixed(1)),
          reviewCount: Number(review.review_count),
        });
      }

      const shops = rows.map((row) => {
        const shopId = Number(row.id);
        const normalizedServices = servicesByShop.get(shopId) || [];
        const operatingHours = hoursByShop.get(shopId) || [];
        const reviewSummary = reviewsByShop.get(shopId) || {
          averageRating: null,
          reviewCount: 0,
        };

        const legacyServices = parseServices(row.services);
        const servicePricing = normalizedServices.length > 0
          ? normalizedServices
          : legacyServices.map((name, index) => ({
              id: null,
              name,
              price: Number(row.price),
              unit: 'per load',
              displayOrder: index,
            }));

        return {
          ...toShopDto(row),
          rating: reviewSummary.averageRating,
          services: servicePricing.map((service) => service.name),
          servicePricing,
          operatingHours,
          reviewSummary,
          phone: row.phone_number,
          isOpenNow: isShopOpenNow(operatingHours),
        };
      });

      return res.json({ shops });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/claimable', async (_req, res, next) => {
    try {
      const [rows] = await shopPool.execute(`
        SELECT id, name, rating, services, price, distance,
          open_until, image_url, address, latitude, longitude,
          description
        FROM laundry_shops
        WHERE is_active = 1
          AND owner_user_id IS NULL
        ORDER BY name ASC, id ASC
      `);

      return res.json({
        shops: rows.map(toShopDto),
      });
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
          SELECT id, name, price, price_unit, display_order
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

      const normalizedServices = serviceRows.map(toServicePriceDto);
      const legacyServices = parseServices(rows[0].services);

      const servicePricing = normalizedServices.length > 0
        ? normalizedServices
        : legacyServices.map((name, index) => ({
            id: null,
            name,
            price: Number(rows[0].price),
            unit: 'per load',
            displayOrder: index,
          }));

      const operatingHours = hoursRows.map(toOperatingHoursDto);
      const reviewSummary = reviewSummaryRows[0];

      const averageRating = reviewSummary.average_rating === null
        ? null
        : Number(Number(reviewSummary.average_rating).toFixed(1));

      return res.json({
        shop: {
          ...toShopDto(rows[0]),
          rating: averageRating,
          phone: rows[0].phone_number,
          services: servicePricing.map((service) => service.name),
          servicePricing,
          operatingHours,
          reviewSummary: {
            averageRating,
            reviewCount: Number(reviewSummary.review_count),
          },
          reviews: reviewRows.map(toReviewDto),
          isOpenNow: isShopOpenNow(operatingHours),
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
    displayOrder: Number(row.display_order),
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

export function isShopOpenNow(operatingHours, now = new Date()) {
  if (!Array.isArray(operatingHours) || operatingHours.length !== 7) {
    return false;
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  const dayIndexes = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const currentDay = dayIndexes[values.weekday];
  const currentMinutes =
    Number(values.hour) * 60 + Number(values.minute);

  const toMinutes = (time) => {
    if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time)) {
      return null;
    }

    const [hours, minutes] = time.split(':').map(Number);

    if (hours > 23 || minutes > 59) return null;

    return hours * 60 + minutes;
  };

  const today = operatingHours.find(
    (hours) => hours.dayOfWeek === currentDay
  );

  const previousDay = operatingHours.find(
    (hours) => hours.dayOfWeek === (currentDay + 6) % 7
  );

  if (today && !today.isClosed) {
    const opens = toMinutes(today.opensAt);
    const closes = toMinutes(today.closesAt);

    if (opens !== null && closes !== null) {
      if (closes > opens) {
        if (currentMinutes >= opens && currentMinutes < closes) {
          return true;
        }
      } else if (
        currentMinutes >= opens ||
        currentMinutes < closes
      ) {
        return true;
      }
    }
  }

  if (previousDay && !previousDay.isClosed) {
    const opens = toMinutes(previousDay.opensAt);
    const closes = toMinutes(previousDay.closesAt);

    if (
      opens !== null &&
      closes !== null &&
      closes <= opens &&
      currentMinutes < closes
    ) {
      return true;
    }
  }

  return false;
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
