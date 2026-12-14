
import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import multer from 'multer';
import cloudinary from '../config/cloudinary.js';

function readShop(body = {}) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const coord = (value) => (
    value === '' || value == null ? null : Number(value)
  );

  const shop = {
    name: text(body.name, 150),
    address: text(body.address, 255),
    price: Number(body.price),
    distance: Number(body.distance || 0),
    open_until: text(body.openUntil, 40),
    image_url: text(body.image, 1000),
    latitude: coord(body.latitude),
    longitude: coord(body.longitude),
    phone_number: text(body.phoneNumber, 25),
    description: text(body.description, 2000),
    is_active: body.isActive === false ? 0 : 1,
  };

  if (!shop.name) return { error: 'Shop name is required.' };

  if (
    !Number.isFinite(shop.price)
    || !Number.isFinite(shop.distance)
    || shop.price < 0
    || shop.price >= 1e8
    || shop.distance < 0
    || shop.distance >= 1e5
  ) {
    return { error: 'Price and distance must be valid non-negative numbers.' };
  }

  if (
    (shop.latitude !== null && (
      !Number.isFinite(shop.latitude) || Math.abs(shop.latitude) > 90
    ))
    || (shop.longitude !== null && (
      !Number.isFinite(shop.longitude) || Math.abs(shop.longitude) > 180
    ))
  ) {
    return { error: 'Check the latitude and longitude.' };
  }

  if (
    (shop.latitude === null) !== (shop.longitude === null)
  ) {
    return { error: 'Both latitude and longitude are required together.' };
  }

  if (shop.phone_number && !/^\d{11}$/.test(shop.phone_number)) {
    return { error: 'Phone number must contain exactly 11 digits.' };
  }

  if (shop.image_url && !/^https?:\/\//i.test(shop.image_url)) {
    return { error: 'Photo link must start with http or https.' };
  }

  const inputServices = Array.isArray(body.services) ? body.services : [];

  const services = inputServices.map((service) => {
    if (typeof service === 'string') {
      return {
        name: service.trim(),
        price: shop.price,
        priceUnit: 'per load',
      };
    }

    return {
      name: text(service?.name, 120),
      price: Number(service?.price),
      priceUnit: text(service?.priceUnit, 30),
    };
  });

  if (services.some((service) => (
    !service.name
    || !Number.isFinite(service.price)
    || service.price < 0
    || service.price >= 1e8
  ))) {
    return { error: 'Each service needs a name and a valid non-negative price.' };
  }

  const operatingHours = body.operatingHours;

  if (operatingHours !== undefined) {
    if (!Array.isArray(operatingHours) || operatingHours.length !== 7) {
      return { error: 'Operating hours must contain all seven days.' };
    }

    const days = new Set();

    for (const hours of operatingHours) {
      const day = Number(hours?.dayOfWeek);

      if (!Number.isInteger(day) || day < 0 || day > 6 || days.has(day)) {
        return { error: 'Operating hours contain an invalid or duplicate day.' };
      }

      days.add(day);

      if (hours.isClosed !== true) {
        if (
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hours.opensAt ?? ''))
          || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hours.closesAt ?? ''))
        ) {
          return { error: 'Open days need valid opening and closing times.' };
        }
      }
    }
  }

  shop.services = JSON.stringify(services.map((service) => service.name));

  return {
    shop,
    services,
    operatingHours: operatingHours?.map((hours) => ({
      dayOfWeek: Number(hours.dayOfWeek),
      opensAt: hours.isClosed ? null : hours.opensAt,
      closesAt: hours.isClosed ? null : hours.closesAt,
      isClosed: hours.isClosed === true ? 1 : 0,
    })),
  };
}

async function withTransaction(pool, callback) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const result = await callback(connection);

    await connection.commit();

    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function saveServices(connection, shopId, services) {
  await connection.execute(
    'DELETE FROM laundry_shop_services WHERE shop_id = ?',
    [shopId],
  );

  for (let index = 0; index < services.length; index += 1) {
    const service = services[index];

    await connection.execute(
      `INSERT INTO laundry_shop_services
        (shop_id, name, price, price_unit, display_order, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [
        shopId,
        service.name,
        service.price,
        service.priceUnit,
        index,
      ],
    );
  }
}

async function saveOperatingHours(connection, shopId, operatingHours) {
  if (!operatingHours) return;

  await connection.execute(
    'DELETE FROM laundry_shop_hours WHERE shop_id = ?',
    [shopId],
  );

  for (const hours of operatingHours) {
    await connection.execute(
      `INSERT INTO laundry_shop_hours
        (shop_id, day_of_week, opens_at, closes_at, is_closed)
       VALUES (?, ?, ?, ?, ?)`,
      [
        shopId,
        hours.dayOfWeek,
        hours.opensAt,
        hours.closesAt,
        hours.isClosed,
      ],
    );
  }
}


const allowedImageTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter(_req, file, callback) {
    if (!allowedImageTypes.has(file.mimetype)) {
      const error = new Error('Only JPG, PNG, and WebP images are allowed.');
      error.status = 400;
      return callback(error);
    }

    return callback(null, true);
  },
});

function uploadShopImageToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: 'find-my-laundry/shops',
          resource_type: 'image',
          timeout: 120000,
        },
        (error, result) => {
          if (error) return reject(error);
          return resolve(result);
        },
      )
      .end(buffer);
  });
}

export function createAdminRouter(
  pool,
  { uploadImage = uploadShopImageToCloudinary } = {},
) {
  const router = Router();

  const run = async (res, sql, values, table = null) => {
    const [result] = await pool.execute(sql, values);

    if (result.affectedRows === 0 && table) {
      const id = values[values.length - 1];

      const [rows] = await pool.execute(
        `SELECT id FROM ${table} WHERE id = ?`,
        [id],
      );

      if (rows.length === 0) {
        return res.status(404).json({ error: 'Not found.' });
      }
    }

    return res.json({ ok: true });
  };

  router.use(requireAuth, async (req, res, next) => {
    const [rows] = await pool.execute(
      'SELECT is_admin FROM users WHERE id = ?',
      [req.user.id],
    );

    if (!rows[0]?.is_admin) {
      return res.status(403).json({ error: 'Admin access only.' });
    }

    return next();
  });

    router.post(
      '/uploads/shop-image',
      (req, res, next) => {
        imageUpload.single('image')(req, res, (error) => {
          if (!error) return next();

          if (error instanceof multer.MulterError) {
            if (error.code === 'LIMIT_FILE_SIZE') {
              return res.status(413).json({
                error: 'Image must be 5 MB or smaller.',
              });
            }

            return res.status(400).json({
              error: 'Invalid image upload.',
            });
          }

          return res.status(error.status || 400).json({
            error: error.message || 'Invalid image upload.',
          });
        });
      },
      async (req, res) => {
        if (!req.file) {
          return res.status(400).json({
            error: 'Please select an image to upload.',
          });
        }

        try {
          const result = await uploadImage(req.file.buffer);

          if (!result?.secure_url) {
            throw new Error('Cloudinary did not return a secure image URL.');
          }

          return res.status(200).json({
            image: result.secure_url,
            publicId: result.public_id,
          });
        } catch (error) {
          console.error('[admin] Shop image upload failed:', error);

          return res.status(502).json({
            error: 'Image upload failed. Please try again.',
          });
        }
      },
    );

  router.get('/shops', async (_req, res) => {
    const [rows] = await pool.query(`
      SELECT id, name, address, price, distance, rating, description, services,
        latitude, longitude, phone_number AS phoneNumber,
        open_until AS openUntil,
        image_url AS image, is_active AS isActive
      FROM laundry_shops
      ORDER BY name
    `);

    const shops = await Promise.all(rows.map(async (row) => {
      const [serviceRows] = await pool.execute(
        `SELECT name, price, price_unit AS priceUnit
         FROM laundry_shop_services
         WHERE shop_id = ? AND is_active = 1
         ORDER BY display_order, id`,
        [row.id],
      );

      const [hourRows] = await pool.execute(
        `SELECT day_of_week AS dayOfWeek,
          opens_at AS opensAt, closes_at AS closesAt, is_closed AS isClosed
         FROM laundry_shop_hours
         WHERE shop_id = ?
         ORDER BY day_of_week`,
        [row.id],
      );

      let legacyServices = [];

      try {
        legacyServices = typeof row.services === 'string'
          ? JSON.parse(row.services)
          : row.services ?? [];
      } catch {
        legacyServices = [];
      }

      const services = serviceRows.length
        ? serviceRows.map((service) => ({
          ...service,
          price: Number(service.price),
        }))
        : legacyServices.map((name) => ({
          name,
          price: Number(row.price),
          priceUnit: 'per load',
        }));

      return {
        ...row,
        price: Number(row.price),
        distance: Number(row.distance),
        isActive: Boolean(row.isActive),
        services: services.map((service) => service.name),
        servicePricing: services,
        operatingHours: Array.from({ length: 7 }, (_, dayOfWeek) => {
          const hours = hourRows.find(
            (item) => Number(item.dayOfWeek) === dayOfWeek,
          );

          return hours
            ? {
                ...hours,
                isClosed: Boolean(hours.isClosed),
              }
            : {
                dayOfWeek,
                opensAt: null,
                closesAt: null,
                isClosed: true,
              };
        }),
      };
    }));

    res.json({ shops });
  });

  router.post('/shops', async (req, res) => {
    const { shop, services, operatingHours, error } = readShop(req.body);

    if (error) return res.status(400).json({ error });

    const id = await withTransaction(pool, async (connection) => {
      const keys = Object.keys(shop);

      const [result] = await connection.execute(
        `INSERT INTO laundry_shops (${keys.join(', ')})
         VALUES (${keys.map(() => '?').join(', ')})`,
        Object.values(shop),
      );

      await saveServices(connection, result.insertId, services);
      await saveOperatingHours(connection, result.insertId, operatingHours);

      return result.insertId;
    });

    return res.status(201).json({ id });
  });

  router.put('/shops/:id', async (req, res) => {
    const { shop, services, operatingHours, error } = readShop(req.body);

    if (error) return res.status(400).json({ error });

    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Shop ID must be a positive integer.' });
    }

    const updated = await withTransaction(pool, async (connection) => {
      const keys = Object.keys(shop);
      const sets = keys.map((key) => `${key} = ?`);

      const [result] = await connection.execute(
        `UPDATE laundry_shops SET ${sets.join(', ')} WHERE id = ?`,
        [...Object.values(shop), id],
      );

      if (result.affectedRows === 0) {
        const [rows] = await connection.execute(
          'SELECT id FROM laundry_shops WHERE id = ?',
          [id],
        );

        if (rows.length === 0) return false;
      }

      await saveServices(connection, id, services);
      await saveOperatingHours(connection, id, operatingHours);

      return true;
    });

    if (!updated) return res.status(404).json({ error: 'Not found.' });

    return res.json({ ok: true });
  });

  router.patch('/shops/:id/visibility', (req, res) => run(
    res,
    'UPDATE laundry_shops SET is_active = ? WHERE id = ?',
    [req.body?.isActive ? 1 : 0, req.params.id],
    'laundry_shops',
  ));

  router.delete('/shops/:id', (req, res) => run(
    res,
    'DELETE FROM laundry_shops WHERE id = ?',
    [req.params.id],
    'laundry_shops',
  ));

  router.get('/reviews', async (_req, res) => {
    const [reviews] = await pool.query(`
      SELECT
        r.id,
        r.reviewer_name AS authorName,
        r.rating,
        r.comment,
        CASE WHEN r.is_visible = 1 THEN 'published' ELSE 'pending' END AS status,
        s.name AS shopName
      FROM laundry_shop_reviews r
      JOIN laundry_shops s ON s.id = r.shop_id
      ORDER BY r.created_at DESC, r.id DESC
    `);

    res.json({ reviews });
  });

  router.patch('/reviews/:id', async (req, res) => {
    const { status } = req.body ?? {};

    if (!['published', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid review status.' });
    }

    return run(
      res,
      'UPDATE laundry_shop_reviews SET is_visible = ? WHERE id = ?',
      [status === 'published' ? 1 : 0, req.params.id],
      'laundry_shop_reviews',
    );
  });

  router.delete('/reviews/:id', (req, res) => run(
    res,
    'DELETE FROM laundry_shop_reviews WHERE id = ?',
    [req.params.id],
    'laundry_shop_reviews',
  ));

  return router;
}
