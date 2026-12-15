
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';
import { runMigrations } from './migration-runner.js';

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const schemaPath = resolve(backendRoot, 'database/schema.sql');

/**
 * Applies the base database schema and ordered migrations.
 * Demo data is managed separately through the development-only seed script.
 */
export async function initializeDatabase() {
  const schema = await readFile(schemaPath, 'utf8');
  const statements = schema
    .replace(/^[ \t]*--.*$/gm, '')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);

  const connection = await pool.getConnection();
  try {
    for (const statement of statements) {
      await connection.query(statement);
    }
  } finally {
    connection.release();
  }

  await runMigrations(pool);

  console.info('[database] MySQL schema and migrations ready.');
}
