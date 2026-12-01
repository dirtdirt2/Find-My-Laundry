
import { pool } from '../db/pool.js';

export async function findUserByEmail(email) {
    const [rows] = await pool.execute(
        `SELECT
      id,
      full_name,
      email,
      password_hash,
      phone_number,
      location,
      email_verified
    FROM users
    WHERE email = ?
    LIMIT 1`,
        [email]
    );

    return rows[0] || null;
}
