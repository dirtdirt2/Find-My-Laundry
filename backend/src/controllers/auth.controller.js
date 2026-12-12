import { loginUser } from '../services/auth.service.js';

export async function login(req, res, next) {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: 'Email and password are required.',
            });
        }

        const user = await loginUser(email.trim(), password);

        // Prevent session fixation by generating a new session ID.
        req.session.regenerate((error) => {
            if (error) {
                return next(error);
            }

            // Associate the session with the authenticated user.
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

        next(error);
    }
}
