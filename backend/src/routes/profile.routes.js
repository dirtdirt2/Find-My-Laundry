import { Router } from 'express';

function toProfileDto(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phoneNumber: row.phone_number ?? '',
    location: row.location ?? '',
    emailVerified: Boolean(row.email_verified),
  };
}

export function createProfileRouter({ pool, requireAuth }) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  if (typeof requireAuth !== 'function') {
    throw new TypeError('An authentication middleware function is required.');
  }

  const router = Router();

  // Every profile endpoint requires an authenticated user.
  router.use(requireAuth);

  // Retrieve the authenticated user's profile.
  router.get('/', async (req, res, next) => {
    try {
      const [rows] = await pool.execute(`
        SELECT id, full_name, email, phone_number, location, email_verified
        FROM users
        WHERE id = ?
        LIMIT 1
      `, [req.user.id]);

      if (rows.length === 0) {
        return res.status(404).json({
          error: 'User profile not found.',
        });
      }

      return res.json({
        user: toProfileDto(rows[0]),
      });
    } catch (error) {
      return next(error);
    }
  });

  // Update the authenticated user's editable profile fields.
  router.put('/', async (req, res, next) => {
    const { fullName, phoneNumber, location } = req.body ?? {};

    if (
      typeof fullName !== 'string'
      || typeof phoneNumber !== 'string'
      || typeof location !== 'string'
    ) {
      return res.status(400).json({
        error: 'Please provide valid profile information.',
      });
    }

    const normalizedName = fullName.trim();
    const normalizedPhone = phoneNumber.trim();
    const normalizedLocation = location.trim();

    if (normalizedName.length < 2 || normalizedName.length > 100) {
      return res.status(400).json({
        error: 'Full name must be between 2 and 100 characters.',
      });
    }

    if (
      normalizedPhone
      && !/^\+?[0-9\s().-]{7,20}$/.test(normalizedPhone)
    ) {
      return res.status(400).json({
        error: 'Please enter a valid phone number.',
      });
    }

    if (normalizedLocation.length > 160) {
      return res.status(400).json({
        error: 'Location must not exceed 160 characters.',
      });
    }

    try {
      await pool.execute(`
        UPDATE users
        SET full_name = ?,
            phone_number = ?,
            location = ?,
            updated_at = UTC_TIMESTAMP(3)
        WHERE id = ?
      `, [
        normalizedName,
        normalizedPhone,
        normalizedLocation,
        req.user.id,
      ]);

      const [rows] = await pool.execute(`
        SELECT id, full_name, email, phone_number, location, email_verified
        FROM users
        WHERE id = ?
        LIMIT 1
      `, [req.user.id]);

      if (rows.length === 0) {
        return res.status(404).json({
          error: 'User profile not found.',
        });
      }

      return res.json({
        message: 'Profile updated successfully.',
        user: toProfileDto(rows[0]),
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
