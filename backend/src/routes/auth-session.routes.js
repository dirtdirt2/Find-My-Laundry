import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';

export function createAuthSessionRouter() {
  const router = Router();

  router.get('/me', requireAuth, (req, res) => {
    return res.json({
      authenticated: true,
      user: {
        id: req.user.id,
      },
    });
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
