
import { findUserByEmail } from '../models/auth.model.js';
import { verifyPassword } from '../utils/password.js';

export async function loginUser(email, password) {
    const user = await findUserByEmail(email);

    if (!user) {
        throw new Error('Invalid email or password.');
    }

    if (!user.email_verified) {
        throw new Error('Please verify your email before logging in.');
    }

    const isPasswordValid = await verifyPassword(
        password,
        user.password_hash
    );

    if (!isPasswordValid) {
        throw new Error('Invalid email or password.');
    }

    return {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phoneNumber: user.phone_number,
        location: user.location,
    };
}
