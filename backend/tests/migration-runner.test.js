import test from 'node:test';
import assert from 'node:assert/strict';

import {
  up as addLaundryShopCoordinates,
} from '../database/migrations/001_add_laundry_shop_coordinates.js';
import {
  up as addReviewsAndLaundryOrders,
} from '../database/migrations/004_add_reviews_and_laundry_orders.js';
import {
  up as addShopOwnerApplications,
} from '../database/migrations/005_add_shop_owner_applications.js';

import { runMigrations } from '../src/db/migration-runner.js';

function createMigrationConnection(existingColumns = []) {
  const queries = [];
  const executions = [];

  return {
    queries,
    executions,

    async query(sql, params = []) {
      queries.push({ sql, params });
      return [[], []];
    },

    async execute(sql, params = []) {
      executions.push({ sql, params });

      if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) {
        return [
          existingColumns.map((COLUMN_NAME) => ({ COLUMN_NAME })),
          [],
        ];
      }

      if (
        sql.includes('INFORMATION_SCHEMA.STATISTICS')
        || sql.includes('INFORMATION_SCHEMA.TABLE_CONSTRAINTS')
      ) {
        return [[], []];
      }

      if (sql.includes('UPDATE laundry_shops')) {
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected SQL execution: ${sql}`);
    },
  };
}

test('coordinate migration adds both missing columns', async () => {
  const connection = createMigrationConnection();

  await addLaundryShopCoordinates(connection);

  const alterQuery = connection.queries.find(
    (entry) => entry.sql.includes('ALTER TABLE laundry_shops'),
  );

  assert.ok(alterQuery);
  assert.match(alterQuery.sql, /ADD COLUMN latitude DECIMAL\(10, 8\) NULL/);
  assert.match(alterQuery.sql, /ADD COLUMN longitude DECIMAL\(11, 8\) NULL/);

  assert.equal(connection.executions.filter(
    (entry) => entry.sql.includes('UPDATE laundry_shops'),
  ).length, 3);
});

test('coordinate migration adds only the missing column', async () => {
  const connection = createMigrationConnection(['latitude']);

  await addLaundryShopCoordinates(connection);

  const alterQuery = connection.queries.find(
    (entry) => entry.sql.includes('ALTER TABLE laundry_shops'),
  );

  assert.ok(alterQuery);
  assert.doesNotMatch(alterQuery.sql, /ADD COLUMN latitude/);
  assert.match(alterQuery.sql, /ADD COLUMN longitude/);
});

test('coordinate migration preserves existing coordinate values', async () => {
  const connection = createMigrationConnection([
    'latitude',
    'longitude',
  ]);

  await addLaundryShopCoordinates(connection);

  const alterQuery = connection.queries.find(
    (entry) => entry.sql.includes('ALTER TABLE laundry_shops'),
  );

  assert.equal(alterQuery, undefined);

  const updates = connection.executions.filter(
    (entry) => entry.sql.includes('UPDATE laundry_shops'),
  );

  assert.equal(updates.length, 3);

  for (const update of updates) {
    assert.match(update.sql, /COALESCE\(latitude, \?\)/);
    assert.match(update.sql, /COALESCE\(longitude, \?\)/);
  }
});

test('reviews and laundry orders migration adds ownership, review attribution, and order storage', async () => {
  const connection = createMigrationConnection();

  await addReviewsAndLaundryOrders(connection);

  const queries = connection.queries.map((entry) => entry.sql).join('\n');
  assert.match(queries, /ADD COLUMN owner_user_id CHAR\(36\) NULL/);
  assert.match(queries, /ADD COLUMN reviewer_id CHAR\(36\) NULL/);
  assert.match(queries, /uq_laundry_shop_reviews_shop_reviewer/);
  assert.match(queries, /CREATE TABLE IF NOT EXISTS laundry_orders/);
  assert.match(queries, /'ready_for_pickup'/);
});

test('migration runner applies pending migrations only once', async (t) => {
  t.mock.method(console, 'info', () => {});

  const appliedMigrations = new Set();
  const queries = [];
  const executions = [];
  let releaseCount = 0;

  const connection = {
    async query(sql, params = []) {
      queries.push({ sql, params });

      if (sql.includes('GET_LOCK')) {
        return [[{ acquired: 1 }], []];
      }

      return [[], []];
    },

    async execute(sql, params = []) {
      executions.push({ sql, params });

      if (sql.includes('SELECT id FROM schema_migrations')) {
        return [
          appliedMigrations.has(params[0])
            ? [{ id: params[0] }]
            : [],
          [],
        ];
      }

      if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) {
        return [[], []];
      }

      if (
        sql.includes('INFORMATION_SCHEMA.STATISTICS')
        || sql.includes('INFORMATION_SCHEMA.TABLE_CONSTRAINTS')
      ) {
        return [[], []];
      }

      if (sql.includes('UPDATE laundry_shops')) {
        return [{ affectedRows: 1 }, []];
      }

      if (sql.includes('INSERT INTO schema_migrations')) {
        appliedMigrations.add(params[0]);
        return [{ affectedRows: 1 }, []];
      }

      throw new Error(`Unexpected SQL execution: ${sql}`);
    },

    release() {
      releaseCount += 1;
    },
  };

  const fakePool = {
    async getConnection() {
      return connection;
    },
  };

  await runMigrations(fakePool);
  await runMigrations(fakePool);

  assert.equal(appliedMigrations.size, 5);
  assert.ok(appliedMigrations.has('001_add_laundry_shop_coordinates'));
  assert.ok(appliedMigrations.has('002_add_laundry_shop_details'));
  assert.ok(appliedMigrations.has('003_add_admin_and_reviews'));
  assert.ok(appliedMigrations.has('004_add_reviews_and_laundry_orders'));
  assert.ok(appliedMigrations.has('005_add_shop_owner_applications'));

  assert.equal(executions.filter(
    (entry) => entry.sql.includes('UPDATE laundry_shops'),
  ).length, 3);

  assert.equal(
    queries.filter((entry) => entry.sql.includes('ALTER TABLE laundry_shops')).length,
    5,
  );
  assert.equal(
    queries.filter((entry) => entry.sql.includes('CREATE TABLE IF NOT EXISTS laundry_shop_')).length,
    5,
  );

  assert.equal(
    queries.filter((entry) => entry.sql.includes('GET_LOCK')).length,
    2,
  );

  assert.equal(
    queries.filter((entry) => entry.sql.includes('RELEASE_LOCK')).length,
    2,
  );

  assert.equal(releaseCount, 2);
});

test('shop owner applications migration creates application and private document tables', async () => {
  const queries = [];

  const connection = {
    async query(sql) {
      queries.push(sql);
      return [[], []];
    },
  };

  await addShopOwnerApplications(connection);

  assert.equal(queries.length, 2);

  const applicationTable = queries.find(
    (sql) => sql.includes('CREATE TABLE IF NOT EXISTS laundry_shop_owner_applications'),
  );

  const documentTable = queries.find(
    (sql) => sql.includes('CREATE TABLE IF NOT EXISTS laundry_shop_owner_application_documents'),
  );

  assert.ok(applicationTable);
  assert.ok(documentTable);

  assert.match(applicationTable, /'new_shop', 'claim_existing'/);
  assert.match(applicationTable, /'pending'/);
  assert.match(applicationTable, /'under_review'/);
  assert.match(applicationTable, /decision_reason TEXT/);
  assert.match(applicationTable, /admin_notes TEXT/);
  assert.match(applicationTable, /fk_owner_applications_applicant/);
  assert.match(applicationTable, /fk_owner_applications_shop/);
  assert.match(applicationTable, /fk_owner_applications_reviewer/);

  assert.match(documentTable, /cloudinary_public_id VARCHAR/);
  assert.match(documentTable, /cloudinary_asset_id VARCHAR/);
  assert.match(documentTable, /DEFAULT 'authenticated'/);
  assert.match(documentTable, /original_filename VARCHAR/);
  assert.match(documentTable, /file_size_bytes BIGINT/);
  assert.match(documentTable, /fk_owner_application_documents_application/);
});
