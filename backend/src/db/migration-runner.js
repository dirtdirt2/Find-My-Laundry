import { readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const migrationsDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../database/migrations',
);

const MIGRATION_LOCK = 'find_my_laundry_migrations';

export async function runMigrations(pool) {
  const connection = await pool.getConnection();
  let lockAcquired = false;

  try {
    // Prevent multiple application instances from running migrations simultaneously.
    const [lockRows] = await connection.query(
      'SELECT GET_LOCK(?, 30) AS acquired',
      [MIGRATION_LOCK],
    );

    if (Number(lockRows[0]?.acquired) !== 1) {
      throw new Error('Could not acquire the database migration lock.');
    }

    lockAcquired = true;

    // Keep track of successfully applied migrations.
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(190) NOT NULL PRIMARY KEY,
        applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const files = (await readdir(migrationsDirectory))
      .filter((file) => file.endsWith('.js'))
      .sort();

    const seenMigrationIds = new Set();

    for (const file of files) {
      if (!/^\d+_[a-z0-9_-]+\.js$/i.test(file)) {
        throw new Error(`Invalid migration filename: ${file}`);
      }

      const migration = await import(
        pathToFileURL(resolve(migrationsDirectory, file)).href
      );

      if (
        typeof migration.id !== 'string'
        || typeof migration.up !== 'function'
      ) {
        throw new Error(`Invalid migration implementation: ${file}`);
      }

      if (seenMigrationIds.has(migration.id)) {
        throw new Error(`Duplicate migration ID: ${migration.id}`);
      }

      seenMigrationIds.add(migration.id);

      const [appliedRows] = await connection.execute(
        'SELECT id FROM schema_migrations WHERE id = ?',
        [migration.id],
      );

      if (appliedRows.length > 0) {
        console.info(`[database] Migration already applied: ${migration.id}`);
        continue;
      }

      console.info(`[database] Applying migration: ${migration.id}`);

      await migration.up(connection);

      await connection.execute(
        'INSERT INTO schema_migrations (id) VALUES (?)',
        [migration.id],
      );

      console.info(`[database] Migration applied: ${migration.id}`);
    }
  } finally {
    try {
      if (lockAcquired) {
        await connection.query(
          'SELECT RELEASE_LOCK(?)',
          [MIGRATION_LOCK],
        );
      }
    } finally {
      connection.release();
    }
  }
}