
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

        return res.status(200).json({
            message: 'Login successful.',
            user,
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
