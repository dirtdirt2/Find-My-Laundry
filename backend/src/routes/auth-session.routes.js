
import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';

export function createAuthSessionRouter(pool) {
  const router = Router();

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const [rows] = await pool.execute(
        'SELECT is_admin FROM users WHERE id = ?',
        [req.user.id],
      );

      if (!rows.length) {
        return res.status(404).json({
          authenticated: false,
          message: 'User account not found.',
        });
      }

      return res.json({
        authenticated: true,
        user: {
          id: req.user.id,
          is_admin: Boolean(rows[0].is_admin),
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/logout', (req, res, next) => {
    if (!req.session) {
      return res.json({
        message: 'Logged out successfully.',
      });
    }

    req.session.destroy((error) => {
      if (error) {
        return next(error);
      }

      res.clearCookie('find_my_laundry.sid', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
      });

      return res.json({
        message: 'Logged out successfully.',
      });
    });
  });

  return router;
}
