const sampleShops = [
  {
    id: 1,
    name: 'Wash Your Problems',
    latitude: 13.6218,
    longitude: 123.1948,
  },
  {
    id: 2,
    name: 'Seoul Hanger Laundry Shop',
    latitude: 13.6240,
    longitude: 123.1970,
  },
  {
    id: 3,
    name: 'Superbubbles Laundry Services',
    latitude: 13.6195,
    longitude: 123.1920,
  },
];

export const id = '001_add_laundry_shop_coordinates';

export async function up(connection) {
  const [rows] = await connection.execute(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'laundry_shops'
      AND COLUMN_NAME IN ('latitude', 'longitude')
  `);

  const existingColumns = new Set(
    rows.map((row) => row.COLUMN_NAME),
  );

  const missingColumns = [];

  if (!existingColumns.has('latitude')) {
    missingColumns.push(
      'ADD COLUMN latitude DECIMAL(10, 8) NULL',
    );
  }

  if (!existingColumns.has('longitude')) {
    missingColumns.push(
      'ADD COLUMN longitude DECIMAL(11, 8) NULL',
    );
  }

  if (missingColumns.length > 0) {
    await connection.query(`
      ALTER TABLE laundry_shops
      ${missingColumns.join(', ')}
    `);
  }

  for (const shop of sampleShops) {
    await connection.execute(`
      UPDATE laundry_shops
      SET latitude = COALESCE(latitude, ?),
          longitude = COALESCE(longitude, ?)
      WHERE id = ? AND name = ?
    `, [
      shop.latitude,
      shop.longitude,
      shop.id,
      shop.name,
    ]);
  }
}