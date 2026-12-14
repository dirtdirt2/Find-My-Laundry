import 'dotenv/config';
import { pool } from '../src/db/pool.js';

const DEMO_MARKER = '[FML_DEMO_SEED_V1]';
const ORIGINAL_DESCRIPTION =
  'Sample laundry shop listing for local development. Confirm business information before publishing.';

const imageUrls = [
  'https://images.unsplash.com/photo-1545173168-9f1947eebb7f?q=80&w=600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1517677208171-0bc6725a3e60?q=80&w=600&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1521656693074-0ef32e80a5d5?q=80&w=600&auto=format&fit=crop',
];

const shops = [
  {
    name: 'Wash Your Problems',
    area: 'Centro, Naga City',
    latitude: 13.6218, longitude: 123.1948,
    price: 90, openUntil: '9 PM', image: 0,
    services: [
      ['Wash, Dry & Fold', 90, 'per 5 kg'],
      ['Self-Service Washing', 60, 'per load'],
      ['Comforter Cleaning', 180, 'per piece'],
      ['Express Service', 150, 'per 5 kg'],
    ],
    closedDay: null, opens: '07:00:00', closes: '21:00:00',
    reviews: [
      ['Mika R.', 5, 'Clothes came back clean and neatly folded. The staff were friendly.'],
      ['Paolo D.', 4, 'Good service and reasonable prices. Pickup was smooth.'],
    ],
  },
  {
    name: 'Seoul Hanger Laundry Shop',
    area: 'Triangulo, Naga City',
    latitude: 13.6240, longitude: 123.1970,
    price: 110, openUntil: '7 PM', image: 1,
    services: [
      ['Regular Laundry', 110, 'per 5 kg'],
      ['Wash & Iron', 150, 'per 5 kg'],
      ['Dry Cleaning', 220, 'per piece'],
      ['Bedsheet Cleaning', 100, 'per set'],
    ],
    closedDay: 0, opens: '08:00:00', closes: '19:00:00',
    reviews: [
      ['Angela C.', 5, 'Very accommodating staff and carefully handled clothes.'],
      ['Joshua M.', 4, 'Clean shop and consistent service. A little busy on weekends.'],
    ],
  },
  {
    name: 'Superbubbles Laundry Services',
    area: 'Magsaysay Avenue, Naga City',
    latitude: 13.6195, longitude: 123.1920,
    price: 120, openUntil: '9 PM', image: 2,
    services: [
      ['Full-Service Laundry', 120, 'per 5 kg'],
      ['Self-Service Laundry', 70, 'per load'],
      ['Blanket Cleaning', 200, 'per piece'],
      ['Ironing', 35, 'per piece'],
    ],
    closedDay: null, opens: '07:00:00', closes: '21:00:00',
    reviews: [
      ['Bea L.', 5, 'Everything smelled fresh and the turnaround was quick.'],
      ['Carlo P.', 4, 'Good value for money. The shop is easy to find.'],
    ],
  },
  {
    name: 'FreshFold Laundry Hub',
    area: 'Concepcion Pequeña, Naga City',
    latitude: 13.6260, longitude: 123.2020,
    price: 100, openUntil: '8 PM', image: 0,
    services: [
      ['Wash, Dry & Fold', 100, 'per 5 kg'],
      ['Comforter Cleaning', 190, 'per piece'],
      ['Ironing', 30, 'per piece'],
    ],
    closedDay: 0, opens: '07:30:00', closes: '20:00:00',
    reviews: [
      ['Nina G.', 5, 'Neatly packed laundry and helpful staff.'],
      ['Mark T.', 4, 'Affordable and convenient for weekly laundry.'],
    ],
  },
  {
    name: 'SpinCycle Express',
    area: 'Tabuco, Naga City',
    latitude: 13.6160, longitude: 123.2000,
    price: 85, openUntil: '10 PM', image: 1,
    services: [
      ['Self-Service Wash', 55, 'per load'],
      ['Self-Service Dry', 65, 'per load'],
      ['Full-Service Laundry', 85, 'per 5 kg'],
      ['Express Laundry', 160, 'per 5 kg'],
    ],
    closedDay: null, opens: '06:00:00', closes: '22:00:00',
    reviews: [
      ['Rica S.', 5, 'Convenient hours and fast machines.'],
      ['Ethan B.', 4, 'Great option when I need laundry done quickly.'],
    ],
  },
  {
    name: 'Suds & Go Laundry',
    area: 'Peñafrancia, Naga City',
    latitude: 13.6130, longitude: 123.1900,
    price: 95, openUntil: '8 PM', image: 2,
    services: [
      ['Regular Laundry', 95, 'per 5 kg'],
      ['Delicate Fabric Wash', 140, 'per 5 kg'],
      ['Blanket Cleaning', 180, 'per piece'],
    ],
    closedDay: 1, opens: '08:00:00', closes: '20:00:00',
    reviews: [
      ['Ella V.', 5, 'My delicate clothes were handled with care.'],
      ['Luis A.', 4, 'Friendly service and fair pricing.'],
    ],
  },
  {
    name: 'CleanNest Laundry Studio',
    area: 'San Felipe, Naga City',
    latitude: 13.6330, longitude: 123.1870,
    price: 130, openUntil: '7 PM', image: 0,
    services: [
      ['Premium Wash & Fold', 130, 'per 5 kg'],
      ['Comforter Cleaning', 230, 'per piece'],
      ['Shoe Cleaning', 180, 'per pair'],
      ['Ironing', 40, 'per piece'],
    ],
    closedDay: 0, opens: '08:00:00', closes: '19:00:00',
    reviews: [
      ['Sam D.', 5, 'Careful cleaning and excellent presentation.'],
      ['Trisha F.', 5, 'The shop takes good care of delicate items.'],
    ],
  },
  {
    name: 'EcoWash Laundry Station',
    area: 'Cararayan, Naga City',
    latitude: 13.6410, longitude: 123.1770,
    price: 105, openUntil: '8 PM', image: 1,
    services: [
      ['Regular Laundry', 105, 'per 5 kg'],
      ['Gentle Wash', 135, 'per 5 kg'],
      ['Blanket Cleaning', 190, 'per piece'],
    ],
    closedDay: 2, opens: '07:00:00', closes: '20:00:00',
    reviews: [
      ['Dani K.', 5, 'Laundry was fresh and the service was efficient.'],
      ['Noel R.', 4, 'Nice experience and transparent pricing.'],
    ],
  },
  {
    name: 'Premium Press & Fold',
    area: 'Bagumbayan Norte, Naga City',
    latitude: 13.6280, longitude: 123.1950,
    price: 145, openUntil: '8 PM', image: 2,
    services: [
      ['Premium Laundry', 145, 'per 5 kg'],
      ['Wash & Iron', 175, 'per 5 kg'],
      ['Curtain Cleaning', 250, 'per set'],
      ['Dry Cleaning', 240, 'per piece'],
    ],
    closedDay: null, opens: '08:00:00', closes: '20:00:00',
    reviews: [
      ['Ivy M.', 5, 'Clothes were returned in excellent condition.'],
      ['Andre C.', 4, 'A bit more expensive, but the quality is good.'],
    ],
  },
  {
    name: 'BudgetWash Laundry Center',
    area: 'Balatas, Naga City',
    latitude: 13.6080, longitude: 123.2040,
    price: 75, openUntil: '7 PM', image: 0,
    services: [
      ['Budget Laundry', 75, 'per 5 kg'],
      ['Self-Service Wash', 50, 'per load'],
      ['Self-Service Dry', 55, 'per load'],
      ['Ironing', 25, 'per piece'],
    ],
    closedDay: 0, opens: '07:00:00', closes: '19:00:00',
    reviews: [
      ['Jessa P.', 5, 'Affordable and reliable laundry service.'],
      ['Miguel E.', 4, 'Good prices and straightforward service.'],
    ],
  },
];

async function seedDemoShops() {
  const environment = String(process.env.NODE_ENV || '').toLowerCase();
  const database = String(process.env.DB_NAME || process.env.MYSQLDATABASE || '').trim();

  if (environment !== 'development') {
    throw new Error('Refusing to seed: NODE_ENV must explicitly be development.');
  }

  if (database !== 'find_my_laundry') {
    throw new Error('Refusing to seed: DB_NAME must be exactly find_my_laundry.');
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    let created = 0;
    let updated = 0;

    for (const [index, shop] of shops.entries()) {
      const [matches] = await connection.execute(
        'SELECT id, owner_user_id, description FROM laundry_shops WHERE name = ? FOR UPDATE',
        [shop.name],
      );

      if (matches.length > 1) {
        throw new Error(`Multiple shops named "${shop.name}" exist. Resolve the duplicate first.`);
      }

      const existing = matches[0];
      const isOriginalSample = index < 3
        && existing?.description === ORIGINAL_DESCRIPTION;

      if (existing && (
        existing.owner_user_id !== null
        || (!isOriginalSample && !existing.description.includes(DEMO_MARKER))
      )) {
        throw new Error(`"${shop.name}" is not a confirmed demo listing. No changes were made.`);
      }

      const description =
        `${DEMO_MARKER} Fictional demonstration listing for local development only. `
        + `Illustrative map pin near ${shop.area}; not a verified business.`;

      const services = shop.services.map(([name]) => name);

      if (existing) {
        await connection.execute(`
          UPDATE laundry_shops
          SET rating = ?, services = ?, price = ?, distance = 0,
              open_until = ?, image_url = ?, address = ?,
              latitude = ?, longitude = ?, phone_number = NULL,
              description = ?, is_active = 1
          WHERE id = ? AND owner_user_id IS NULL
        `, [
          4.5, JSON.stringify(services), shop.price, shop.openUntil,
          imageUrls[shop.image], shop.area, shop.latitude, shop.longitude,
          description, existing.id,
        ]);

        updated += 1;
      } else {
        const [result] = await connection.execute(`
          INSERT INTO laundry_shops
            (name, rating, services, price, distance, open_until,
             image_url, address, latitude, longitude, phone_number,
             description, is_active, owner_user_id)
          VALUES (?, 4.5, ?, ?, 0, ?, ?, ?, ?, ?, NULL, ?, 1, NULL)
        `, [
          shop.name, JSON.stringify(services), shop.price, shop.openUntil,
          imageUrls[shop.image], shop.area, shop.latitude, shop.longitude,
          description,
        ]);

        shop.id = result.insertId;
        created += 1;
      }

      if (!shop.id) {
        shop.id = existing.id;
      }

      await connection.execute(
        'DELETE FROM laundry_shop_services WHERE shop_id = ?',
        [shop.id],
      );

      for (const [order, [name, price, unit]] of shop.services.entries()) {
        await connection.execute(`
          INSERT INTO laundry_shop_services
            (shop_id, name, price, price_unit, display_order, is_active)
          VALUES (?, ?, ?, ?, ?, 1)
        `, [shop.id, name, price, unit, order]);
      }

      await connection.execute(
        'DELETE FROM laundry_shop_hours WHERE shop_id = ?',
        [shop.id],
      );

      for (let day = 0; day < 7; day += 1) {
        const isClosed = day === shop.closedDay;

        await connection.execute(`
          INSERT INTO laundry_shop_hours
            (shop_id, day_of_week, opens_at, closes_at, is_closed)
          VALUES (?, ?, ?, ?, ?)
        `, [
          shop.id,
          day,
          isClosed ? null : shop.opens,
          isClosed ? null : shop.closes,
          isClosed ? 1 : 0,
        ]);
      }

      for (const [reviewerName, rating, comment] of shop.reviews) {
        const [existingReviews] = await connection.execute(`
          SELECT id
          FROM laundry_shop_reviews
          WHERE shop_id = ? AND reviewer_name = ? AND comment = ?
          LIMIT 1
        `, [shop.id, reviewerName, comment]);

        if (existingReviews.length === 0) {
          await connection.execute(`
            INSERT INTO laundry_shop_reviews
              (shop_id, reviewer_id, reviewer_name, rating, comment, is_visible)
            VALUES (?, NULL, ?, ?, ?, 1)
          `, [shop.id, reviewerName, rating, comment]);
        }
      }
    }

    await connection.commit();

    console.info(`[demo-seed] Complete. Created: ${created}; updated: ${updated}.`);
    console.info(`[demo-seed] ${shops.length} fictional shops now have services, weekly hours, and reviews.`);
    console.info('[demo-seed] All listings are marked as development-only demo data.');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

try {
  await seedDemoShops();
} catch (error) {
  console.error('[demo-seed] Failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
