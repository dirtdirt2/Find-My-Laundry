import 'dotenv/config';
import { pool } from '../src/db/pool.js';

const email = process.argv[2]?.trim().toLowerCase() ?? '';
const [result] = await pool.execute('UPDATE users SET is_admin = 1 WHERE email = ?', [email]);
console.log(result.affectedRows ? `${email} is now an admin.` : 'No account with that email. Register it first.');
await pool.end();
