
import { Router } from 'express';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import cloudinary from '../config/cloudinary.js';
import { randomUUID } from 'node:crypto';
import { readShop } from './admin.routes.js';

const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const MAX_DOCUMENTS = 5;

const ALLOWED_DOCUMENT_TYPES = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const ACTIVE_APPLICATION_STATUSES = [
  'pending',
  'under_review',
];

const MAX_SHOP_PHOTO_SIZE = 5 * 1024 * 1024;

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCUMENT_SIZE,
    files: MAX_DOCUMENTS + 1,
    fields: 20,
    fieldSize: 20 * 1024,
  },
});

function handleApplicationUploads(req, res, next) {
  evidenceUpload.fields([
    { name: 'documents', maxCount: MAX_DOCUMENTS },
    { name: 'shopPhoto', maxCount: 1 },
  ])(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'Each uploaded file must be within its allowed size limit.',
        });
      }

      if (
        error.code === 'LIMIT_FILE_COUNT'
        || error.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        return res.status(400).json({
          error: 'Invalid upload. You can submit up to five evidence documents and one shop photo.',
        });
      }
    }

    return next(error);
  });
}

async function validateEvidenceFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return 'Please upload at least one supporting evidence document.';
  }

  if (files.length > MAX_DOCUMENTS) {
    return 'You can upload a maximum of five evidence documents.';
  }

  for (const file of files) {
    const detectedType = await fileTypeFromBuffer(file.buffer);

    if (!detectedType || !ALLOWED_DOCUMENT_TYPES.has(detectedType.mime)) {
      return 'Only PDF, JPG, PNG, and WebP documents are allowed.';
    }

    file.detectedMime = detectedType.mime;
    file.detectedFormat = ALLOWED_DOCUMENT_TYPES.get(detectedType.mime);

    if (file.mimetype !== detectedType.mime) {
      return 'A document has an invalid or mismatched file type.';
    }

    if (file.originalname.length > 255) {
      return 'Evidence filenames must be 255 characters or fewer.';
    }
  }

  return null;
}

function sanitizeOriginalFilename(filename) {
  return String(filename || 'evidence')
    .replace(/[\/\\\0]/g, '_')
    .replace(/[\r\n]/g, '')
    .trim()
    .slice(0, 255) || 'evidence';
}

async function cleanupUploadedEvidence(assets, deleteEvidence) {
  return Promise.allSettled(
    assets.map((asset) => deleteEvidence(asset.publicId))
  );
}

async function uploadApplicationEvidence(
  files,
  uploadEvidence,
  deleteEvidence,
) {
  const uploadedAssets = [];

  try {
    for (const file of files) {
      const asset = await uploadEvidence(
        file.buffer,
        file.detectedFormat,
      );

      uploadedAssets.push({
        ...asset,
        originalFilename: sanitizeOriginalFilename(file.originalname),
        mimeType: file.detectedMime,
        fileSizeBytes: file.buffer.length,
      });
    }

    return uploadedAssets;
  } catch (error) {
    const cleanupResults = await cleanupUploadedEvidence(
      uploadedAssets,
      deleteEvidence,
    );

    for (const result of cleanupResults) {
      if (result.status === 'rejected') {
        console.error(
          '[owner-applications] Evidence cleanup failed:',
          result.reason,
        );
      }
    }

    throw error;
  }
}

function uploadEvidenceToCloudinary(buffer, format) {
  return new Promise((resolve, reject) => {
    const publicId = `${randomUUID()}.${format}`;

    cloudinary.uploader.upload_stream(
      {
        resource_type: 'raw',
        type: 'authenticated',
        folder: 'find-my-laundry/owner-evidence',
        public_id: publicId,
        overwrite: false,
        timeout: 120000,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        if (!result?.public_id || !result?.asset_id) {
          return reject(
            new Error('Cloudinary returned incomplete evidence metadata.')
          );
        }

        return resolve({
          publicId: result.public_id,
          assetId: result.asset_id,
          resourceType: result.resource_type,
          deliveryType: result.type,
          format: result.format || format,
          bytes: result.bytes,
        });
      }
    ).end(buffer);
  });
}

function deleteEvidenceFromCloudinary(publicId) {
  return cloudinary.uploader.destroy(publicId, {
    resource_type: 'raw',
    type: 'authenticated',
    invalidate: true,
  });
}

const ALLOWED_SHOP_PHOTO_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

async function validateShopPhoto(file) {
  if (!file) return null;

  if (file.size > MAX_SHOP_PHOTO_SIZE) {
    return 'Shop photo must be 5 MB or smaller.';
  }

  const detectedType = await fileTypeFromBuffer(file.buffer);

  if (
    !detectedType
    || !ALLOWED_SHOP_PHOTO_TYPES.has(detectedType.mime)
  ) {
    return 'Shop photos must be JPG, PNG, or WebP images.';
  }

  if (file.mimetype !== detectedType.mime) {
    return 'The shop photo has an invalid or mismatched file type.';
  }

  return null;
}

function uploadShopImageToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream(
      {
        folder: 'find-my-laundry/shops',
        resource_type: 'image',
        timeout: 120000,
      },
      (error, result) => {
        if (error) return reject(error);

        if (!result?.secure_url || !result?.public_id) {
          return reject(
            new Error('Cloudinary returned incomplete shop photo metadata.')
          );
        }

        return resolve(result);
      },
    ).end(buffer);
  });
}

function deleteShopImageFromCloudinary(publicId) {
  return cloudinary.uploader.destroy(publicId, {
    resource_type: 'image',
    invalidate: true,
  });
}

function readProposedShopData(value) {
  let body;

  try {
    body = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return { error: 'Shop information must be valid JSON.' };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Valid shop information is required.' };
  }

  const result = readShop({
    ...body,
    image: '',
    isActive: false,
  });

  if (result.error) {
    return result;
  }

  return {
    shop: result.shop,
    services: result.services,
    operatingHours: result.operatingHours,
  };
}

function readApplicationInput(body = {}) {
  const applicationType = String(body.applicationType ?? '').trim();

  if (applicationType === 'new_shop') {
    const result = readProposedShopData(body.proposedShopData);

    if (result.error) {
      return result;
    }

    return {
      applicationType,
      shopId: null,
      proposedShopData: result,
    };
  }

  if (applicationType === 'claim_existing') {
    const shopId = Number(body.shopId);

    if (!Number.isSafeInteger(shopId) || shopId <= 0) {
      return { error: 'Select a valid laundry shop to claim.' };
    }

    return {
      applicationType,
      shopId,
      proposedShopData: null,
    };
  }

  return {
    error: 'Application type must be new_shop or claim_existing.',
  };
}

async function withTransaction(pool, callback) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const result = await callback(connection);

    await connection.commit();

    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function parseStoredShopData(value) {
  if (!value) {
    return null;
  }

  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  return typeof value === 'object' && !Array.isArray(value)
    ? value
    : null;
}

export function createOwnerApplicationsRouter({
  pool,
  requireAuth,
  uploadEvidence = uploadEvidenceToCloudinary,
  deleteEvidence = deleteEvidenceFromCloudinary,
  uploadShopImage = uploadShopImageToCloudinary,
  deleteShopImage = deleteShopImageFromCloudinary,
}) {
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('A database pool with an execute method is required.');
  }

  if (typeof pool.getConnection !== 'function') {
    throw new TypeError('A database pool with a getConnection method is required.');
  }

  if (typeof requireAuth !== 'function') {
    throw new TypeError('An authentication middleware function is required.');
  }

  const router = Router();

  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const [rows] = await pool.execute(
        `SELECT
          a.id,
          a.application_type,
          a.shop_id,
          a.proposed_shop_data,
          a.status,
          a.decision_reason,
          a.created_at,
          a.updated_at,
          a.reviewed_at,
          s.name AS shop_name
        FROM laundry_shop_owner_applications a
        LEFT JOIN laundry_shops s
          ON s.id = a.shop_id
        WHERE a.applicant_user_id = ?
        ORDER BY a.created_at DESC, a.id DESC`,
        [req.user.id],
      );

      const documentsByApplication = new Map();

      if (rows.length > 0) {
        const placeholders = rows.map(() => '?').join(', ');
        const applicationIds = rows.map((row) => row.id);

        const [documents] = await pool.execute(
          `SELECT
            application_id,
            original_filename,
            mime_type,
            file_size_bytes,
            uploaded_at
          FROM laundry_shop_owner_application_documents
          WHERE application_id IN (${placeholders})
          ORDER BY uploaded_at ASC, id ASC`,
          applicationIds,
        );

        for (const document of documents) {
          const key = String(document.application_id);

          if (!documentsByApplication.has(key)) {
            documentsByApplication.set(key, []);
          }

          documentsByApplication.get(key).push({
            filename: document.original_filename,
            mimeType: document.mime_type,
            fileSizeBytes: Number(document.file_size_bytes),
            uploadedAt: document.uploaded_at,
          });
        }
      }

      const applications = rows.map((row) => {
        const proposedShopData = parseStoredShopData(
          row.proposed_shop_data,
        );

        const documents = documentsByApplication.get(String(row.id)) || [];

        return {
          id: row.id,
          applicationType: row.application_type,
          shopId: row.shop_id,
          shopName:
            row.shop_name
            || proposedShopData?.shop?.name
            || null,
          proposedShopData,
          status: row.status,
          decisionReason: row.decision_reason,
          submittedAt: row.created_at,
          updatedAt: row.updated_at,
          reviewedAt: row.reviewed_at,
          documentCount: documents.length,
          documents,
        };
      });

      return res.json({ applications });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/', handleApplicationUploads, async (req, res, next) => {
    let uploadedAssets = [];
    let uploadedShopPhoto = null;

    try {
      const input = readApplicationInput(req.body);

      if (input.error) {
        return res.status(400).json({ error: input.error });
      }

      const evidenceFiles = req.files?.documents || [];
      const shopPhoto = req.files?.shopPhoto?.[0] || null;

      const evidenceError = await validateEvidenceFiles(evidenceFiles);

      if (evidenceError) {
        return res.status(400).json({ error: evidenceError });
      }

      if (shopPhoto && input.applicationType !== 'new_shop') {
        return res.status(400).json({
          error: 'Shop photos can only be submitted with new shop applications.',
        });
      }

      const shopPhotoError = await validateShopPhoto(shopPhoto);

      if (shopPhotoError) {
        return res.status(400).json({ error: shopPhotoError });
      }

      if (shopPhoto) {
        uploadedShopPhoto = await uploadShopImage(shopPhoto.buffer);

        if (!uploadedShopPhoto?.secure_url || !uploadedShopPhoto?.public_id) {
          throw new Error('Shop photo upload returned incomplete metadata.');
        }

        input.proposedShopData.shop.image_url = uploadedShopPhoto.secure_url;
      }

      uploadedAssets = await uploadApplicationEvidence(
        evidenceFiles,
        uploadEvidence,
        deleteEvidence,
      );

      const application = await withTransaction(pool, async (connection) => {
        const [users] = await connection.execute(
          `SELECT email_verified
          FROM users
          WHERE id = ?
          LIMIT 1
          FOR UPDATE`,
          [req.user.id],
        );

        if (users.length === 0) {
          const error = new Error('User account not found.');
          error.statusCode = 404;
          throw error;
        }

        if (!users[0].email_verified) {
          const error = new Error(
            'Please verify your email before submitting an application.',
          );
          error.statusCode = 403;
          throw error;
        }

        if (input.applicationType === 'claim_existing') {
          const [shops] = await connection.execute(
            `SELECT id, owner_user_id
            FROM laundry_shops
            WHERE id = ?
            LIMIT 1
            FOR UPDATE`,
            [input.shopId],
          );

          if (shops.length === 0) {
            const error = new Error('The selected laundry shop was not found.');
            error.statusCode = 404;
            throw error;
          }

          if (shops[0].owner_user_id) {
            const error = new Error(
              'This laundry shop already has an owner.',
            );
            error.statusCode = 409;
            throw error;
          }

          const [existingApplications] = await connection.execute(
            `SELECT id
            FROM laundry_shop_owner_applications
            WHERE applicant_user_id = ?
              AND application_type = 'claim_existing'
              AND shop_id = ?
              AND status IN (?, ?)
            LIMIT 1`,
            [
              req.user.id,
              input.shopId,
              ...ACTIVE_APPLICATION_STATUSES,
            ],
          );

          if (existingApplications.length > 0) {
            const error = new Error(
              'You already have an active application for this shop.',
            );
            error.statusCode = 409;
            throw error;
          }
        }

        const [applicationResult] = await connection.execute(
          `INSERT INTO laundry_shop_owner_applications
            (
              applicant_user_id,
              application_type,
              shop_id,
              proposed_shop_data
            )
          VALUES (?, ?, ?, ?)`,
          [
            req.user.id,
            input.applicationType,
            input.shopId,
            input.proposedShopData
              ? JSON.stringify(input.proposedShopData)
              : null,
          ],
        );

        const applicationId = applicationResult.insertId;

        for (const asset of uploadedAssets) {
          await connection.execute(
            `INSERT INTO laundry_shop_owner_application_documents
              (
                application_id,
                cloudinary_public_id,
                cloudinary_asset_id,
                resource_type,
                delivery_type,
                file_format,
                original_filename,
                mime_type,
                file_size_bytes
              )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              applicationId,
              asset.publicId,
              asset.assetId,
              asset.resourceType,
              asset.deliveryType,
              asset.format,
              asset.originalFilename,
              asset.mimeType,
              asset.fileSizeBytes,
            ],
          );
        }

        return {
          id: applicationId,
          applicationType: input.applicationType,
          shopId: input.shopId,
          status: 'pending',
          documentCount: uploadedAssets.length,
        };
      });

      return res.status(201).json({
        message: 'Your application has been submitted successfully.',
        application,
      });
    } catch (error) {
      if (uploadedAssets.length > 0) {
        const cleanupResults = await cleanupUploadedEvidence(
          uploadedAssets,
          deleteEvidence,
        );

        for (const result of cleanupResults) {
          if (result.status === 'rejected') {
            console.error(
              '[owner-applications] Evidence cleanup failed:',
              result.reason,
            );
          }
        }
      }

      if (uploadedShopPhoto?.public_id) {
        try {
          await deleteShopImage(uploadedShopPhoto.public_id);
        } catch (cleanupError) {
          console.error(
            '[owner-applications] Shop photo cleanup failed:',
            cleanupError,
          );
        }
      }

      if (error.statusCode) {
        return res.status(error.statusCode).json({
          error: error.message,
        });
      }

      return next(error);
    }
  });

return router;

}
