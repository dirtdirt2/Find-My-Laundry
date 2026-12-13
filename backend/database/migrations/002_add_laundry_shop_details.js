export const id = '002_add_laundry_shop_details';

export async function up(connection) {
  const [columns] = await connection.execute(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'laundry_shops'
      AND COLUMN_NAME = 'phone_number'
  `);

  if (columns.length === 0) {
    await connection.query(`
      ALTER TABLE laundry_shops
      ADD COLUMN phone_number VARCHAR(25) NULL AFTER address
    `);
  }

  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_shop_services (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      shop_id INT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      price DECIMAL(10,2) UNSIGNED NOT NULL,
      price_unit VARCHAR(30) NOT NULL DEFAULT '',
      display_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      KEY idx_laundry_shop_services_shop_active (shop_id, is_active, display_order),
      CONSTRAINT fk_laundry_shop_services_shop FOREIGN KEY (shop_id)
        REFERENCES laundry_shops(id) ON DELETE CASCADE,
      CONSTRAINT chk_laundry_shop_services_active CHECK (is_active IN (0, 1))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_shop_hours (
      shop_id INT UNSIGNED NOT NULL,
      day_of_week TINYINT UNSIGNED NOT NULL,
      opens_at TIME NULL,
      closes_at TIME NULL,
      is_closed TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (shop_id, day_of_week),
      CONSTRAINT fk_laundry_shop_hours_shop FOREIGN KEY (shop_id)
        REFERENCES laundry_shops(id) ON DELETE CASCADE,
      CONSTRAINT chk_laundry_shop_hours_day CHECK (day_of_week BETWEEN 0 AND 6),
      CONSTRAINT chk_laundry_shop_hours_closed CHECK (is_closed IN (0, 1)),
      CONSTRAINT chk_laundry_shop_hours_times CHECK (
        is_closed = 1 OR (opens_at IS NOT NULL AND closes_at IS NOT NULL)
      )
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_shop_reviews (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      shop_id INT UNSIGNED NOT NULL,
      reviewer_name VARCHAR(100) NOT NULL,
      rating TINYINT UNSIGNED NOT NULL,
      comment TEXT NOT NULL,
      is_visible TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      KEY idx_laundry_shop_reviews_shop_visible_created (shop_id, is_visible, created_at),
      CONSTRAINT fk_laundry_shop_reviews_shop FOREIGN KEY (shop_id)
        REFERENCES laundry_shops(id) ON DELETE CASCADE,
      CONSTRAINT chk_laundry_shop_reviews_rating CHECK (rating BETWEEN 1 AND 5),
      CONSTRAINT chk_laundry_shop_reviews_visible CHECK (is_visible IN (0, 1))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}
