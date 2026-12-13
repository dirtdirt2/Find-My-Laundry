export const id = '003_add_reviews_and_laundry_orders';

async function hasColumn(connection, tableName, columnName) {
  const [rows] = await connection.execute(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ?
      AND COLUMN_NAME = ?
  `, [tableName, columnName]);

  return rows.length > 0;
}

async function hasIndex(connection, tableName, indexName) {
  const [rows] = await connection.execute(`
    SELECT INDEX_NAME
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = ?
      AND INDEX_NAME = ?
  `, [tableName, indexName]);

  return rows.length > 0;
}

async function hasConstraint(connection, tableName, constraintName) {
  const [rows] = await connection.execute(`
    SELECT CONSTRAINT_NAME
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = ?
      AND CONSTRAINT_NAME = ?
  `, [tableName, constraintName]);

  return rows.length > 0;
}

export async function up(connection) {
  if (!(await hasColumn(connection, 'users', 'account_role'))) {
    await connection.query(`
      ALTER TABLE users
      ADD COLUMN account_role ENUM('customer', 'shop_owner', 'admin')
        NOT NULL DEFAULT 'customer' AFTER email_verified
    `);
  }

  if (!(await hasColumn(connection, 'laundry_shops', 'owner_user_id'))) {
    await connection.query(`
      ALTER TABLE laundry_shops
      ADD COLUMN owner_user_id CHAR(36) NULL AFTER phone_number
    `);
  }

  if (!(await hasIndex(connection, 'laundry_shops', 'idx_laundry_shops_owner'))) {
    await connection.query(`
      ALTER TABLE laundry_shops
      ADD KEY idx_laundry_shops_owner (owner_user_id)
    `);
  }

  if (!(await hasConstraint(connection, 'laundry_shops', 'fk_laundry_shops_owner'))) {
    await connection.query(`
      ALTER TABLE laundry_shops
      ADD CONSTRAINT fk_laundry_shops_owner FOREIGN KEY (owner_user_id)
        REFERENCES users(id) ON DELETE SET NULL
    `);
  }

  if (!(await hasColumn(connection, 'laundry_shop_reviews', 'reviewer_id'))) {
    await connection.query(`
      ALTER TABLE laundry_shop_reviews
      ADD COLUMN reviewer_id CHAR(36) NULL AFTER shop_id
    `);
  }

  if (!(await hasIndex(
    connection,
    'laundry_shop_reviews',
    'uq_laundry_shop_reviews_shop_reviewer',
  ))) {
    await connection.query(`
      ALTER TABLE laundry_shop_reviews
      ADD UNIQUE KEY uq_laundry_shop_reviews_shop_reviewer (shop_id, reviewer_id)
    `);
  }

  if (!(await hasConstraint(
    connection,
    'laundry_shop_reviews',
    'fk_laundry_shop_reviews_reviewer',
  ))) {
    await connection.query(`
      ALTER TABLE laundry_shop_reviews
      ADD CONSTRAINT fk_laundry_shop_reviews_reviewer FOREIGN KEY (reviewer_id)
        REFERENCES users(id) ON DELETE SET NULL
    `);
  }

  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_orders (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_number VARCHAR(32) NOT NULL,
      customer_id CHAR(36) NOT NULL,
      shop_id INT UNSIGNED NOT NULL,
      status ENUM('pending', 'washing', 'ready_for_pickup') NOT NULL DEFAULT 'pending',
      submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      UNIQUE KEY uq_laundry_orders_order_number (order_number),
      KEY idx_laundry_orders_customer_submitted (customer_id, submitted_at),
      KEY idx_laundry_orders_shop_status (shop_id, status),
      CONSTRAINT fk_laundry_orders_customer FOREIGN KEY (customer_id)
        REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_laundry_orders_shop FOREIGN KEY (shop_id)
        REFERENCES laundry_shops(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
