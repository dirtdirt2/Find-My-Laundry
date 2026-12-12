export function createLoginController(loginUser) {
  if (typeof loginUser !== 'function') {
    throw new TypeError('A loginUser function must be provided.');
  }

  return async function login(req, res, next) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({
          message: 'Email and password are required.',
        });
      }

      const user = await loginUser(email.trim(), password);

      // Regenerate the session ID to prevent session fixation.
      req.session.regenerate((error) => {
        if (error) {
          return next(error);
        }

        // Store the authenticated user's ID in the new session.
        req.session.userId = user.id;

        req.session.save((error) => {
          if (error) {
            return next(error);
          }

          return res.status(200).json({
            message: 'Login successful.',
            user,
          });
        });
      });
    } catch (error) {
      if (
        error.message === 'Invalid email or password.' ||
        error.message === 'Please verify your email before logging in.'
      ) {
        return res.status(401).json({
          message: error.message,
        });
      }

      return next(error);
    }
  };
}
