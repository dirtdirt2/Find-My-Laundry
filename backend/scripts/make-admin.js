
import 'dotenv/config';
import { pool } from '../src/db/pool.js';

const email = process.argv[2]?.trim().toLowerCase() ?? '';

try {
  if (!email) {
    console.error('Usage: npm run admin:promote -- user@example.com');
    process.exitCode = 1;
  } else {
    const [users] = await pool.execute(
      'SELECT id, is_admin FROM users WHERE email = ?',
      [email],
    );

    if (users.length === 0) {
      console.log('No account with that email. Register it first.');
    } else if (Number(users[0].is_admin) === 1) {
      console.log(`${email} is already an admin.`);
    } else {
      await pool.execute(
        'UPDATE users SET is_admin = 1 WHERE id = ?',
        [users[0].id],
      );

      console.log(`${email} is now an admin.`);
    }
  }
} catch (error) {
  console.error('Failed to promote administrator:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
