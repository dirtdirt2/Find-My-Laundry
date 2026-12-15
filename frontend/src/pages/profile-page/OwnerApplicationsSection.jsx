
import { useEffect, useState } from 'react';
import {
  Building2,
  FileText,
  Plus,
  Send,
  Store,
  Upload,
} from 'lucide-react';

import './OwnerApplicationsSection.css';

import {
  DAYS,
  INITIAL_SHOP,
  INITIAL_HOURS,
  INITIAL_SERVICES,
  STATUS_LABELS,
  formatDate,
  validateOwnerApplication,
} from './OwnerApplicationsSection.js';

import {
  getClaimableLaundryShops,
  getMyOwnerApplications,
  submitOwnerApplication,
} from '../../services/api.js';

export default function OwnerApplicationsSection() {
  const [applications, setApplications] = useState([]);
  const [claimableShops, setClaimableShops] = useState([]);

  const [applicationType, setApplicationType] = useState('new_shop');
  const [shopId, setShopId] = useState('');
  const [shop, setShop] = useState(INITIAL_SHOP);
  const [services, setServices] = useState(INITIAL_SERVICES);
  const [hours, setHours] = useState(INITIAL_HOURS);
  const [documents, setDocuments] = useState([]);
  const [shopPhoto, setShopPhoto] = useState(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('warning');

  async function loadApplications() {
    const response = await getMyOwnerApplications();
    setApplications(response.applications || []);
  }

  async function loadClaimableShops() {
    const response = await getClaimableLaundryShops();
    setClaimableShops(response.shops || []);
  }

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const [applicationResponse, shopResponse] = await Promise.all([
          getMyOwnerApplications(),
          getClaimableLaundryShops(),
        ]);

        if (!active) return;

        setApplications(applicationResponse.applications || []);
        setClaimableShops(shopResponse.shops || []);
      } catch (error) {
        if (!active) return;

        if (error.status === 401) {
          window.location.replace('/login');
          return;
        }

        setNotice(error.message || 'Unable to load owner applications.');
        setNoticeType('warning');
      } finally {
        if (active) setIsLoading(false);
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, []);

  function updateShop(field, value) {
    setShop((current) => ({ ...current, [field]: value }));
  }

  function updateService(index, field, value) {
    setServices((current) =>
      current.map((service, i) =>
        i === index ? { ...service, [field]: value } : service
      )
    );
  }

  function updateHours(dayOfWeek, field, value) {
    setHours((current) =>
      current.map((entry) =>
        entry.dayOfWeek === dayOfWeek
          ? { ...entry, [field]: value }
          : entry
      )
    );
  }

  function handleDocuments(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';

    if (selected.length > 5) {
      setNotice('You can upload a maximum of five evidence files.');
      setNoticeType('warning');
      return;
    }

    const allowedTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    const invalid = selected.find((file) => (
      !allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024
    ));

    if (invalid) {
      setNotice(
        'Evidence must be PDF, JPG, PNG, or WebP files no larger than 10 MB each.'
      );
      setNoticeType('warning');
      return;
    }

    setDocuments(selected);
    setNotice('');
  }

    function handleShopPhoto(event) {
      const selected = event.target.files?.[0] || null;
      event.target.value = '';

      if (!selected) return;

      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp',
      ];

      if (!allowedTypes.includes(selected.type)) {
        setNotice('Shop photos must be JPG, PNG, or WebP images.');
        setNoticeType('warning');
        return;
      }

      if (selected.size > 5 * 1024 * 1024) {
        setNotice('Shop photo must be 5 MB or smaller.');
        setNoticeType('warning');
        return;
      }

      setShopPhoto(selected);
      setNotice('');
    }

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice('');

    const validationMessage = validateOwnerApplication({
      applicationType,
      shop,
      services,
      shopId,
      documents,
    });

    if (validationMessage) {
      setNotice(validationMessage);
      setNoticeType('warning');
      return;
    }

    const formData = new FormData();
    formData.append('applicationType', applicationType);

    if (applicationType === 'claim_existing') {
      formData.append('shopId', shopId);
    } else {
      const proposedShopData = {
        ...shop,
        price: Number(shop.price),
        distance: Number(shop.distance || 0),
        latitude: shop.latitude === '' ? null : Number(shop.latitude),
        longitude: shop.longitude === '' ? null : Number(shop.longitude),
        services: services.map((service) => ({
          ...service,
          name: service.name.trim(),
          price: Number(service.price),
        })),
        operatingHours: hours,
      };

      formData.append(
        'proposedShopData',
        JSON.stringify(proposedShopData)
      );
    }

    documents.forEach((file) => {
      formData.append('documents', file);
    });

    if (applicationType === 'new_shop' && shopPhoto) {
      formData.append('shopPhoto', shopPhoto);
    }

    setIsSubmitting(true);

    try {
      const response = await submitOwnerApplication(formData);

      setNotice(response.message || 'Your application has been submitted.');
      setNoticeType('success');
      setDocuments([]);
      setShopPhoto(null);
      setShop(INITIAL_SHOP);
      setServices(INITIAL_SERVICES);
      setHours(INITIAL_HOURS);
      setShopId('');

      await Promise.all([loadApplications(), loadClaimableShops()]);
    } catch (error) {
      if (error.status === 401) {
        window.location.replace('/login');
        return;
      }

      setNotice(error.message || 'Unable to submit your application.');
      setNoticeType('warning');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="profile-section owner-applications">
      <div className="profile-section__heading">
        <div>
          <span className="profile-eyebrow">BUSINESS OWNERSHIP</span>
          <h2>Become a laundry shop owner</h2>
        </div>
      </div>

      <div className="profile-card owner-applications__intro">
        <p>
          Own a laundry business? Apply to register your shop or claim an
          existing listing. Our administrators will review your application
          and supporting evidence.
        </p>

        <div className="owner-applications__choices">
          <button
            type="button"
            className={`owner-choice ${applicationType === 'new_shop' ? 'owner-choice--active' : ''}`}
            onClick={() => setApplicationType('new_shop')}
          >
            <Store size={19} />
            <span>Register a new shop</span>
          </button>

          <button
            type="button"
            className={`owner-choice ${applicationType === 'claim_existing' ? 'owner-choice--active' : ''}`}
            onClick={() => setApplicationType('claim_existing')}
          >
            <Building2 size={19} />
            <span>Claim an existing shop</span>
          </button>
        </div>
      </div>

      <form className="profile-card owner-application-form" onSubmit={handleSubmit}>
        {applicationType === 'claim_existing' ? (
          <div className="profile-field">
            <label className="profile-field__label" htmlFor="owner-claim-shop">
              Select a laundry shop
            </label>

            <select
              id="owner-claim-shop"
              value={shopId}
              onChange={(event) => setShopId(event.target.value)}
              required
            >
              <option value="">Choose a shop</option>
              {claimableShops.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.address}
                </option>
              ))}
            </select>

            {claimableShops.length === 0 && (
              <p className="owner-form-hint">
                There are currently no available shops to claim.
              </p>
            )}
          </div>
        ) : (
          <>
            <h3 className="owner-form-heading">Shop information</h3>

            <div className="profile-field">
              <label className="profile-field__label" htmlFor="owner-shop-name">
                Shop name *
              </label>
              <input
                id="owner-shop-name"
                value={shop.name}
                onChange={(event) => updateShop('name', event.target.value)}
                maxLength={150}
                required
              />
            </div>

            <div className="profile-field">
              <label className="profile-field__label" htmlFor="owner-shop-address">
                Business address *
              </label>
              <input
                id="owner-shop-address"
                value={shop.address}
                onChange={(event) => updateShop('address', event.target.value)}
                maxLength={255}
                required
              />
            </div>

            <div className="owner-form-grid">
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="owner-shop-price">
                  Starting price (₱) *
                </label>
                <input
                  id="owner-shop-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={shop.price}
                  onChange={(event) => updateShop('price', event.target.value)}
                  required
                />
              </div>

              <div className="profile-field">
                <label className="profile-field__label" htmlFor="owner-shop-phone">
                  Contact number
                </label>
                <input
                  id="owner-shop-phone"
                  type="tel"
                  maxLength={11}
                  placeholder="09XXXXXXXXX"
                  value={shop.phoneNumber}
                  onChange={(event) => updateShop('phoneNumber', event.target.value)}
                />
              </div>
            </div>

            <div className="profile-field">
              <label className="profile-field__label" htmlFor="owner-shop-description">
                Shop description
              </label>
              <textarea
                id="owner-shop-description"
                rows="3"
                maxLength={2000}
                value={shop.description}
                onChange={(event) => updateShop('description', event.target.value)}
              />
            </div>

            <div className="profile-field">
              <label className="profile-field__label" htmlFor="owner-shop-image">
                Shop photo (optional)
              </label>
              <label className="owner-upload-control">
                <Upload size={18} />
                <span>{shopPhoto ? 'Change shop photo' : 'Choose shop photo'}</span>
                <input
                  id="owner-shop-image"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handleShopPhoto}
                />
              </label>
              {shopPhoto && (
                <p className="owner-form-hint">
                  Selected: {shopPhoto.name}
                </p>
              )}
              <p className="owner-form-hint">
                JPG, PNG, or WebP. Maximum 5 MB.
              </p>
            </div>

            <div className="owner-form-grid">
              <div className="profile-field">
                <label className="profile-field__label" htmlFor="owner-shop-latitude">
                  Latitude (optional)
                </label>
                <input
                  id="owner-shop-latitude"
                  type="number"
                  step="any"
                  value={shop.latitude}
                  onChange={(event) => updateShop('latitude', event.target.value)}
                />
              </div>

              <div className="profile-field">
                <label className="profile-field__label" htmlFor="owner-shop-longitude">
                  Longitude (optional)
                </label>
                <input
                  id="owner-shop-longitude"
                  type="number"
                  step="any"
                  value={shop.longitude}
                  onChange={(event) => updateShop('longitude', event.target.value)}
                />
              </div>
            </div>

            <h3 className="owner-form-heading">Laundry services</h3>

            {services.map((service, index) => (
              <div className="owner-service-row" key={index}>
                <input
                  aria-label={`Service ${index + 1} name`}
                  placeholder="Service name"
                  value={service.name}
                  onChange={(event) => updateService(index, 'name', event.target.value)}
                  maxLength={120}
                />

                <input
                  aria-label={`Service ${index + 1} price`}
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Price"
                  value={service.price}
                  onChange={(event) => updateService(index, 'price', event.target.value)}
                />

                <input
                  aria-label={`Service ${index + 1} price unit`}
                  placeholder="per load"
                  value={service.priceUnit}
                  onChange={(event) => updateService(index, 'priceUnit', event.target.value)}
                  maxLength={30}
                />

                {services.length > 1 && (
                  <button
                    type="button"
                    className="owner-remove-button"
                    onClick={() => setServices((current) => current.filter((_, i) => i !== index))}
                    aria-label={`Remove service ${index + 1}`}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}

            <button
              type="button"
              className="owner-add-button"
              onClick={() => setServices((current) => [
                ...current,
                { name: '', price: '', priceUnit: 'per load' },
              ])}
            >
              <Plus size={14} /> Add another service
            </button>

            <h3 className="owner-form-heading">Operating hours</h3>

            <div className="owner-hours-list">
              {hours.map((entry) => (
                <div className="owner-hours-row" key={entry.dayOfWeek}>
                  <strong>{DAYS[entry.dayOfWeek]}</strong>

                  <label className="owner-closed-toggle">
                    <input
                      type="checkbox"
                      checked={entry.isClosed}
                      onChange={(event) => updateHours(
                        entry.dayOfWeek,
                        'isClosed',
                        event.target.checked
                      )}
                    />
                    Closed
                  </label>

                  {!entry.isClosed && (
                    <div className="owner-hours-times">
                      <input
                        type="time"
                        aria-label={`${DAYS[entry.dayOfWeek]} opening time`}
                        value={entry.opensAt}
                        onChange={(event) => updateHours(
                          entry.dayOfWeek,
                          'opensAt',
                          event.target.value
                        )}
                      />
                      <span>to</span>
                      <input
                        type="time"
                        aria-label={`${DAYS[entry.dayOfWeek]} closing time`}
                        value={entry.closesAt}
                        onChange={(event) => updateHours(
                          entry.dayOfWeek,
                          'closesAt',
                          event.target.value
                        )}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        <h3 className="owner-form-heading">Supporting evidence</h3>

        <p className="owner-form-hint">
          Upload 1–5 documents showing that you own or are authorized to
          represent this business. Accepted formats: PDF, JPG, PNG, and WebP.
          Maximum 10 MB per file.
        </p>

        <label className="owner-upload-control">
          <Upload size={18} />
          <span>Select supporting documents</span>
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            multiple
            onChange={handleDocuments}
          />
        </label>

        {documents.length > 0 && (
          <ul className="owner-document-list">
            {documents.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <FileText size={14} />
                <span>{file.name}</span>
              </li>
            ))}
          </ul>
        )}

        {notice && (
          <p className={`profile-notice profile-notice--${noticeType}`} role="status">
            {notice}
          </p>
        )}

        <button
          className="profile-button profile-button--primary owner-submit-button"
          type="submit"
          disabled={isSubmitting || isLoading}
        >
          <Send size={15} />
          {isSubmitting ? 'Submitting application...' : 'Submit application'}
        </button>
      </form>

      <div className="profile-section__heading owner-history-heading">
        <div>
          <span className="profile-eyebrow">APPLICATION TRACKING</span>
          <h2>My applications</h2>
        </div>
      </div>

      <div className="owner-application-history">
        {isLoading ? (
          <p className="owner-empty-state">Loading your applications...</p>
        ) : applications.length === 0 ? (
          <p className="owner-empty-state">
            You haven't submitted any owner applications yet.
          </p>
        ) : (
          applications.map((application) => (
            <article className="profile-card owner-application-item" key={application.id}>
              <div className="owner-application-item__top">
                <div>
                  <strong>
                    {application.shopName
                      || application.proposedShopData?.shop?.name
                      || (application.applicationType === 'new_shop'
                        ? 'New shop application'
                        : 'Shop claim application')}
                  </strong>
                  <span>
                    {application.applicationType === 'new_shop'
                      ? 'New shop registration'
                      : 'Existing shop claim'}
                  </span>
                </div>

                <span className={`owner-status owner-status--${application.status}`}>
                  {STATUS_LABELS[application.status] || application.status}
                </span>
              </div>

              <p className="owner-application-date">
                Submitted {formatDate(application.submittedAt)}
              </p>

              <p className="owner-document-count">
                <FileText size={13} />
                {application.documentCount ?? application.documents?.length ?? 0} supporting document(s)
              </p>

              {application.decisionReason && (
                <div className="owner-decision-reason">
                  <strong>Administrator feedback</strong>
                  <p>{application.decisionReason}</p>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
