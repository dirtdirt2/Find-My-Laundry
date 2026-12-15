export const id = '005_add_shop_owner_applications';

export async function up(connection) {
  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_shop_owner_applications (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      applicant_user_id CHAR(36) NOT NULL,
      application_type ENUM('new_shop', 'claim_existing') NOT NULL,
      shop_id INT UNSIGNED NULL,
      proposed_shop_data JSON NULL,
      status ENUM(
        'pending',
        'under_review',
        'approved',
        'rejected',
        'withdrawn'
      ) NOT NULL DEFAULT 'pending',
      reviewed_by CHAR(36) NULL,
      reviewed_at DATETIME(3) NULL,
      decision_reason TEXT NULL,
      admin_notes TEXT NULL,
      created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),

      KEY idx_owner_applications_applicant (
        applicant_user_id,
        created_at
      ),
      KEY idx_owner_applications_shop_status (
        shop_id,
        status
      ),
      KEY idx_owner_applications_status_created (
        status,
        created_at
      ),

      CONSTRAINT fk_owner_applications_applicant
        FOREIGN KEY (applicant_user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

      CONSTRAINT fk_owner_applications_shop
        FOREIGN KEY (shop_id)
        REFERENCES laundry_shops(id)
        ON DELETE SET NULL,

      CONSTRAINT fk_owner_applications_reviewer
        FOREIGN KEY (reviewed_by)
        REFERENCES users(id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB
      DEFAULT CHARSET=utf8mb4
      COLLATE=utf8mb4_unicode_ci
  `);

  await connection.query(`
    CREATE TABLE IF NOT EXISTS laundry_shop_owner_application_documents (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      application_id BIGINT UNSIGNED NOT NULL,
      cloudinary_public_id VARCHAR(255) NOT NULL,
      cloudinary_asset_id VARCHAR(255) NULL,
      resource_type VARCHAR(32) NOT NULL DEFAULT 'raw',
      delivery_type VARCHAR(32) NOT NULL DEFAULT 'authenticated',
      file_format VARCHAR(20) NOT NULL,
      original_filename VARCHAR(255) NOT NULL,
      mime_type VARCHAR(127) NOT NULL,
      file_size_bytes BIGINT UNSIGNED NOT NULL,
      uploaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

      UNIQUE KEY uq_owner_application_document_public_id (
        cloudinary_public_id
      ),
      KEY idx_owner_application_documents_application (
        application_id
      ),

      CONSTRAINT fk_owner_application_documents_application
        FOREIGN KEY (application_id)
        REFERENCES laundry_shop_owner_applications(id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB
      DEFAULT CHARSET=utf8mb4
      COLLATE=utf8mb4_unicode_ci
  `);
}
