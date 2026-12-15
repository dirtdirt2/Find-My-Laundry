import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Bell, Check, ChevronRight, CirclePlus, Edit3, Eye, EyeOff,
  Filter, MapPin, MapPinned, Plus, Search, Star, Trash2, WashingMachine,
  X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { adminRequest, adminUpload, logoutAccount } from '../../services/api.js';
import './AdminPage.css';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function createDefaultOperatingHours() {
  return WEEKDAYS.map((_, dayOfWeek) => ({
    dayOfWeek,
    opensAt: '',
    closesAt: '',
    isClosed: true,
  }));
}

const EMPTY_SHOP = {
  name: '',
  address: '',
  price: '0',
  distance: '0',
  openUntil: '8:00 PM',
  image: '',
  latitude: '',
  longitude: '',
  description: '',
  phoneNumber: '',
  services: [],
  operatingHours: createDefaultOperatingHours(),
  isActive: true,
};

const SERVICES = ['Self-Service', 'Full-Service', 'Dry Cleaning'];

export default function AdminPage() {
  const [screen, setScreen] = useState('home');
  const [shops, setShops] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [ownerApplications, setOwnerApplications] = useState([]);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [applicationFilter, setApplicationFilter] = useState('pending');
  const [decisionReason, setDecisionReason] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);

  const load = useCallback(async () => {
    const [shopData, reviewData, applicationData] = await Promise.all([
      adminRequest('/shops'),
      adminRequest('/reviews'),
      adminRequest('/owner-applications'),
    ]);

    setShops(shopData.shops || []);
    setReviews(reviewData.reviews || []);
    setOwnerApplications(applicationData.applications || []);
    setError('');
  }, []);

  useEffect(() => {
    load().catch((err) => {
      setError(err.message || 'Unable to load admin data.');
    });
  }, [load]);

  const visibleShops = useMemo(() => shops.filter((shop) => {
    const matches = [shop.name, shop.address, ...(shop.services || [])]
      .join(' ').toLowerCase().includes(query.toLowerCase());
    const status = filter === 'Published' ? shop.isActive
      : filter === 'Hidden' ? !shop.isActive
      : filter === 'Full-Service' ? (shop.services || []).includes('Full-Service')
      : true;
    return matches && status;
  }), [shops, query, filter]);

  async function perform(path, method = 'GET', body) {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await adminRequest(path, method, body);
    } catch (err) {
      setError(err.message || 'Something went wrong.');
      setBusy(false);
      return false;
    }

    setNotice('Changes saved successfully.');

    try {
      await load();
    } catch (err) {
      setError(`Changes saved, but the list could not refresh: ${err.message}`);
    } finally {
      setBusy(false);
    }

    return true;
  }

  function openEditor(shop = null) {
    setSelected(shop);

    if (!shop) {
      setDraft({
        ...EMPTY_SHOP,
        operatingHours: createDefaultOperatingHours(),
      });
    } else {
      setDraft({
        ...shop,
        price: String(shop.price ?? 0),
        distance: String(shop.distance ?? 0),
        latitude: shop.latitude == null ? '' : String(shop.latitude),
        longitude: shop.longitude == null ? '' : String(shop.longitude),
        phoneNumber: shop.phoneNumber ?? '',
        services: Array.isArray(shop.services) ? shop.services : [],
        operatingHours: WEEKDAYS.map((_, dayOfWeek) => {
          const hours = shop.operatingHours?.find(
            (item) => Number(item.dayOfWeek) === dayOfWeek
          );

          return {
            dayOfWeek,
            opensAt: hours?.opensAt ?? '',
            closesAt: hours?.closesAt ?? '',
            isClosed: hours ? Boolean(hours.isClosed) : true,
          };
        }),
      });
    }

    setScreen('edit');
  }

  async function uploadShopPhoto(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    setImageUploading(true);
    setError('');
    setNotice('');

    try {
      const compressedFile = await compressShopImage(file);

      const formData = new FormData();
      formData.append('image', compressedFile);

      const result = await adminUpload('/uploads/shop-image', formData);

      setDraft((current) => ({
        ...current,
        image: result.image,
      }));

      const originalSize = (file.size / 1024 / 1024).toFixed(2);
      const compressedSize = (compressedFile.size / 1024).toFixed(0);

      setNotice(
        `Photo uploaded! ${originalSize} MB → ${compressedSize} KB.`,
      );
    } catch (err) {
      setError(err.message || 'Unable to upload shop photo.');
    } finally {
      setImageUploading(false);
      event.target.value = '';
    }
  }

  async function compressShopImage(file) {
  const image = await createImageBitmap(file);

  // Limit the longest side to 1600 pixels.
  const maxDimension = 1600;
  const scale = Math.min(
    1,
    maxDimension / Math.max(image.width, image.height),
  );

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);

  const context = canvas.getContext('2d');

  if (!context) {
    image.close();
    throw new Error('Unable to process this image.');
  }

  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();

  // Convert to WebP at 82% quality.
  const blob = await new Promise((resolve) => {
    canvas.toBlob(resolve, 'image/webp', 0.82);
  });

  if (!blob) {
    throw new Error('Unable to compress this image.');
  }

  const filename = file.name.replace(/\.[^.]+$/, '');

  return new File([blob], `${filename}.webp`, {
    type: 'image/webp',
  });
}

  async function saveShop(event) {
    event.preventDefault();
    if (!draft || imageUploading) return;
    const payload = {
      ...draft,
      price: Number(draft.price),
      distance: Number(draft.distance),
      latitude: draft.latitude === '' ? null : Number(draft.latitude),
      longitude: draft.longitude === '' ? null : Number(draft.longitude),
    };
    const ok = await perform(
      draft.id ? `/shops/${draft.id}` : '/shops',
      draft.id ? 'PUT' : 'POST',
      payload,
    );
    if (ok) {
      setSelected(draft.id ? { ...draft, ...payload } : null);
      setScreen('home');
    }
  }

  async function toggleShop(shop) {
    await perform(`/shops/${shop.id}/visibility`, 'PATCH', { isActive: !shop.isActive });
  }

  async function removeShop(shop) {
    if (window.confirm(`Delete ${shop.name}? This cannot be undone.`)) {
      const ok = await perform(`/shops/${shop.id}`, 'DELETE');

      if (ok) {
        setSelected(null);
        setScreen('home');
      }
    }
  }

  async function moderateReview(review, status) {
    await perform(`/reviews/${review.id}`, 'PATCH', { status });
  }

  async function deleteReview(review) {
    if (window.confirm('Remove this customer feedback? Use this for inappropriate, irrelevant, or otherwise unacceptable comments. This action cannot be undone.')) {
      await perform(`/reviews/${review.id}`, 'DELETE');
    }
  }

  async function openApplications() {
    setError('');
    setNotice('');

    try {
      const data = await adminRequest('/owner-applications');

      setOwnerApplications(data.applications || []);
      setSelectedApplication(null);
      setScreen('applications');
    } catch (err) {
      setError(err.message || 'Unable to load owner applications.');
    }
  }

  async function openApplication(applicationId) {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const data = await adminRequest(`/owner-applications/${applicationId}`);

      setSelectedApplication(data.application);
      setDecisionReason(data.application.decisionReason || '');
      setAdminNotes(data.application.adminNotes || '');
      setScreen('application-detail');
    } catch (err) {
      setError(err.message || 'Unable to load application details.');
    } finally {
      setBusy(false);
    }
  }

  async function downloadApplicationEvidence(documentId) {
    if (!selectedApplication) return;

    try {
      const data = await adminRequest(
        `/owner-applications/${selectedApplication.id}/documents/${documentId}/download`,
      );

      window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err.message || 'Unable to download evidence.');
    }
  }

  async function reviewApplication(status) {
    if (!selectedApplication) return;

    if (status === 'rejected' && !decisionReason.trim()) {
      setError('Please provide a reason before rejecting this application.');
      return;
    }

    const confirmed = window.confirm(
      status === 'approved'
        ? 'Approve this ownership application?'
        : status === 'rejected'
          ? 'Reject this ownership application?'
          : 'Move this application into review?',
    );

    if (!confirmed) return;

    const success = await perform(
      `/owner-applications/${selectedApplication.id}/review`,
      'PATCH',
      {
        status,
        decisionReason: decisionReason.trim(),
        adminNotes: adminNotes.trim(),
      },
    );

    if (success) {
      const data = await adminRequest(
        `/owner-applications/${selectedApplication.id}`,
      );

      setSelectedApplication(data.application);
    }
  }

  function back() {
    if (screen === 'edit') setScreen(selected ? 'selection' : 'home');
    else if (screen === 'selection') setScreen('navigation');
    else if (screen === 'application-detail') setScreen('applications');
    else if (screen === 'navigation' || screen === 'results') setScreen('home');
    else setScreen('home');
  }

  const pendingCount = reviews.filter((review) => review.status !== 'published').length;

  const pendingApplicationCount = ownerApplications.filter(
    (application) => application.status === 'pending',
  ).length;

  const activeApplicationCount = ownerApplications.filter(
    (application) => ['pending', 'under_review'].includes(application.status),
  ).length;

  const visibleApplications = useMemo(() => {
    if (applicationFilter === 'all') return ownerApplications;

    return ownerApplications.filter(
      (application) => application.status === applicationFilter,
    );
  }, [ownerApplications, applicationFilter]);

  return (
    <main className="admin-shell">
      {screen === 'home' && (
        <>
          <header className="admin-header">
            <div className="admin-brand">
              <span className="admin-brand-icon"><WashingMachine size={20} /></span>
              <div>
                <strong>Find My Laundry</strong>
                <small>Naga City · Admin</small>
              </div>
            </div>

            <div className="admin-header-actions">
              <button
                className="admin-back-app"
                onClick={() => window.location.assign('/')}
              >
                <ArrowLeft size={15} />
                <span>Back to App</span>
              </button>

              <button
                className="admin-icon-button"
                aria-label="Notifications"
                onClick={() => setScreen('reviews')}
              >
                <Bell size={19} />
                {pendingCount > 0 && <i />}
              </button>
            </div>
          </header>
          <section className="admin-home-content">
            <h1>Manage laundry shops</h1>
            <p className="admin-subtitle">Keep shop information and listings up to date.</p>
            <button className="admin-search" onClick={() => { setQuery(''); setScreen('results'); }}>
              <Search size={18} /><span>Search shops to manage...</span><Filter size={18} />
            </button>
            <div className="admin-stats">
              <div><strong>{shops.length}</strong><span>Total shops</span></div>
              <div><strong>{shops.filter((s) => s.isActive).length}</strong><span>Published</span></div>
              <div><strong>{pendingCount}</strong><span>Pending reviews</span></div>
            </div>
            <div className="admin-section-heading"><h2>Shop locations</h2>
              <button onClick={() => setScreen('navigation')}>View map <ChevronRight size={15} /></button>
            </div>
            <div className="admin-shop-list">
              {shops.slice(0, 4).map((shop) => <ShopRow key={shop.id} shop={shop}
                onOpen={() => { setSelected(shop); setScreen('selection'); }}
                onEdit={() => openEditor(shop)} onToggle={() => toggleShop(shop)} />)}
              {!shops.length && <EmptyState text="No shops have been added yet." />}
            </div>
            <button className="admin-primary-button admin-add-button" onClick={() => openEditor()}>
              <Plus size={18} /> Add shop
            </button>
            <button className="admin-secondary-button" onClick={() => setScreen('reviews')}>
              Manage customer reviews {pendingCount > 0 && <span className="admin-count">{pendingCount}</span>}
            </button>
            <button className="admin-secondary-button" onClick={openApplications}>
              Manage owner applications
              {activeApplicationCount > 0 && (
                <span className="admin-count">{activeApplicationCount}</span>
              )}
            </button>
          </section>
          <AdminFooter active="home" onNavigate={setScreen} />
        </>
      )}

      {screen === 'results' && (
        <>
          <SubHeader title="Search shops" onBack={back} />
          <section className="admin-page-content">
            <label className="admin-search admin-search-input"><Search size={18} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search laundry shops" autoFocus />
              {query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={16} /></button>}
            </label>
            <div className="admin-filter-row">
              {['All', 'Published', 'Hidden', 'Full-Service'].map((item) =>
                <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}
            </div>
            <div className="admin-section-heading"><h2>Manage {visibleShops.length} shops</h2>
              <button onClick={() => openEditor()}><Plus size={15} /> Add shop</button>
            </div>
            <div className="admin-shop-list">
              {visibleShops.map((shop) => <ShopRow key={shop.id} shop={shop}
                onOpen={() => { setSelected(shop); setScreen('selection'); }}
                onEdit={() => openEditor(shop)} onToggle={() => toggleShop(shop)} />)}
              {!visibleShops.length && <EmptyState text="No shops match your search." />}
            </div>
          </section>
          <AdminFooter active="shops" onNavigate={setScreen} />
        </>
      )}

      {screen === 'navigation' && (
        <section className="admin-map-screen">
          <div className="admin-map-canvas">
            <MapBackdrop />
            <div className="admin-map-search"><button onClick={back}><ArrowLeft size={19} /></button>
              <label><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search shop pins" /></label>
            </div>
            <div className="admin-map-hint">Tap a pin to edit it</div>
            {shops.filter((s) => s.latitude != null && s.longitude != null).map((shop, index) =>
              <button key={shop.id} className={`admin-map-pin pin-${index % 5}`}
                style={{ left: `${15 + (index * 19) % 70}%`, top: `${27 + (index * 23) % 48}%` }}
                onClick={() => { setSelected(shop); setScreen('selection'); }} aria-label={shop.name}>
                <MapPin size={27} fill="currentColor" /><span>₱{shop.price}/kg</span>
              </button>)}
            <div className="admin-map-zoom"><button aria-label="Zoom in"><ZoomIn size={20} /></button>
              <button aria-label="Zoom out"><ZoomOut size={20} /></button></div>
            <button className="admin-map-add" onClick={() => openEditor()}><Plus size={17} /> Add shop pin</button>
          </div>
        </section>
      )}

      {screen === 'selection' && selected && (
        <section className="admin-map-screen">
          <div className="admin-map-canvas">
            <MapBackdrop />
            <div className="admin-map-search"><button onClick={back}><ArrowLeft size={19} /></button>
              <label><Search size={16} /><input placeholder="Search shop pins" /></label></div>
            <div className="admin-map-selected-pin"><MapPin size={38} fill="currentColor" /><span>₱{selected.price}/kg</span></div>
            <div className="admin-selection-sheet">
              <div className="admin-sheet-handle" />
              <div className="admin-selection-title"><div><h2>{selected.name}</h2>
                <p>{selected.address || 'Naga City, Camarines Sur'}</p></div>
                <span className={selected.isActive ? 'status-live' : 'status-hidden'}>{selected.isActive ? '● Live' : '● Hidden'}</span>
              </div>
              <p className="admin-selection-price">₱{selected.price}<small> / kg</small></p>
              <div className="admin-selection-actions">
                <button className="admin-primary-button" onClick={() => openEditor(selected)}><Edit3 size={16} /> Edit shop</button>
                <button className="admin-secondary-button" onClick={() => openEditor(selected)}><MapPinned size={16} /> Move pin</button>
              </div>
            </div>
          </div>
        </section>
      )}

      {screen === 'edit' && draft && (
        <>
          <SubHeader title={draft.id ? 'Edit Shop' : 'Add Shop'} onBack={back} />
          <form
            className="admin-edit-form"
            onSubmit={saveShop}
          >
            <div className="admin-photo-preview">
              {draft.image ? (
                <img
                  src={draft.image}
                  alt="Shop preview"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <div>
                  <WashingMachine size={38} />
                  <span>Shop photo</span>
                </div>
              )}

              <label className="admin-photo-link">
                {imageUploading ? 'Uploading photo...' : 'Choose photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={uploadShopPhoto}
                  disabled={imageUploading}
                />
              </label>
            </div>
            <label>Shop name<input required maxLength="150" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label>Address<input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} /></label>
            <label>Description<textarea rows="3" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <div className="admin-form-grid">
              <label>Starting price (₱)<input type="number" min="0" step="0.01" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></label>
              <label>Distance (km)<input type="number" min="0" step="0.01" value={draft.distance} onChange={(e) => setDraft({ ...draft, distance: e.target.value })} /></label>
            </div>
            <label>
              Shop contact number (optional)
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                maxLength={11}
                pattern="[0-9]{11}"
                placeholder="09XXXXXXXXX"
                title="Enter an 11-digit phone number."
                value={draft.phoneNumber}
                onChange={(e) => setDraft({
                  ...draft,
                  phoneNumber: e.target.value.replace(/\D/g, '').slice(0, 11),
                })}
              />
            </label>

            <div className="admin-form-section admin-hours-section">
              <strong>Operating hours</strong>
              <small>Set opening and closing times for each day, or mark the shop as closed.</small>

              <div className="admin-hours-list">
                {WEEKDAYS.map((day, dayOfWeek) => {
                  const hours = draft.operatingHours.find(
                    (item) => item.dayOfWeek === dayOfWeek
                  );

                  return (
                    <div className="admin-hours-row" key={dayOfWeek}>
                      <div className="admin-hours-day">
                        <strong>{day}</strong>

                        <label className="admin-hours-closed">
                          <input
                            type="checkbox"
                            checked={hours.isClosed}
                            onChange={(e) => setDraft((current) => ({
                              ...current,
                              operatingHours: current.operatingHours.map((item) =>
                                item.dayOfWeek === dayOfWeek
                                  ? { ...item, isClosed: e.target.checked }
                                  : item
                              ),
                            }))}
                          />
                          Closed
                        </label>
                      </div>

                      <div className="admin-hours-times">
                        <label>
                          Opens
                          <input
                            type="time"
                            required={!hours.isClosed}
                            disabled={hours.isClosed}
                            value={hours.opensAt}
                            onChange={(e) => setDraft((current) => ({
                              ...current,
                              operatingHours: current.operatingHours.map((item) =>
                                item.dayOfWeek === dayOfWeek
                                  ? { ...item, opensAt: e.target.value }
                                  : item
                              ),
                            }))}
                          />
                        </label>

                        <label>
                          Closes
                          <input
                            type="time"
                            required={!hours.isClosed}
                            disabled={hours.isClosed}
                            value={hours.closesAt}
                            onChange={(e) => setDraft((current) => ({
                              ...current,
                              operatingHours: current.operatingHours.map((item) =>
                                item.dayOfWeek === dayOfWeek
                                  ? { ...item, closesAt: e.target.value }
                                  : item
                              ),
                            }))}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="admin-form-section"><strong>Services & Pricing</strong>
              <div className="admin-service-options">{SERVICES.map((service) =>
                <button type="button" key={service} className={draft.services.includes(service) ? 'selected' : ''}
                  onClick={() => setDraft({ ...draft, services: draft.services.includes(service)
                    ? draft.services.filter((s) => s !== service) : [...draft.services, service] })}>
                  {draft.services.includes(service) && <Check size={14} />}{service}</button>)}</div>
            </div>
            <div className="admin-form-section"><strong>Map pin location</strong>
              <div className="admin-form-grid">
                <label>Latitude<input type="number" step="any" value={draft.latitude} onChange={(e) => setDraft({ ...draft, latitude: e.target.value })} /></label>
                <label>Longitude<input type="number" step="any" value={draft.longitude} onChange={(e) => setDraft({ ...draft, longitude: e.target.value })} /></label>
              </div>
              <small>Enter the shop's map coordinates to place its pin.</small>
            </div>
            <div className="admin-edit-actions">
              {draft.id && <button type="button" className="admin-danger-button" onClick={() => removeShop(draft)}>Delete shop</button>}
              <button
                type="submit"
                className="admin-primary-button"
                disabled={busy || imageUploading}
              >
                {imageUploading ? 'Uploading photo...' : busy ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </>
      )}

      {screen === 'applications' && (
        <>
          <SubHeader title="Owner Applications" onBack={back} />
          <section className="admin-page-content">
            <p className="admin-subtitle">
              Review requests from customers who want to manage laundry shops.
            </p>

            <div className="admin-filter-row">
              {[
                ['pending', 'Pending'],
                ['under_review', 'Under Review'],
                ['approved', 'Approved'],
                ['rejected', 'Rejected'],
                ['all', 'All'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={applicationFilter === value ? 'active' : ''}
                  onClick={() => setApplicationFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="admin-section-heading">
              <h2>{visibleApplications.length} Applications</h2>
            </div>

            <div className="admin-application-list">
              {visibleApplications.map((application) => (
                <article className="admin-application-card" key={application.id}>
                  <button
                    className="admin-application-main"
                    onClick={() => openApplication(application.id)}
                    disabled={busy}
                  >
                    <div className="admin-application-top">
                      <strong>{application.applicant_name || 'Unknown applicant'}</strong>
                      <span className={`application-status status-${application.status}`}>
                        {application.status.replace('_', ' ')}
                      </span>
                    </div>

                    <span className="admin-application-type">
                      {application.application_type === 'new_shop'
                        ? 'New shop registration'
                        : 'Claim existing shop'}
                    </span>

                    <span className="admin-application-shop">
                      {application.shop_name || 'New shop proposal'}
                    </span>

                    <span className="admin-application-meta">
                      {application.applicant_email}
                    </span>

                    <span className="admin-application-meta">
                      Submitted: {new Date(application.created_at).toLocaleDateString()}
                      {' · '}
                      {application.documentCount} evidence file(s)
                    </span>
                  </button>
                </article>
              ))}

              {!visibleApplications.length && (
                <EmptyState text="No applications found in this category." />
              )}
            </div>
          </section>
        </>
      )}

      {screen === 'application-detail' && selectedApplication && (
        <>
          <SubHeader
            title="Application Details"
            onBack={() => setScreen('applications')}
          />

          <section className="admin-page-content">
            <div className="admin-application-detail-header">
              <span className={`application-status status-${selectedApplication.status}`}>
                {selectedApplication.status.replace('_', ' ')}
              </span>
              <p className="admin-subtitle">
                Submitted {new Date(selectedApplication.submittedAt).toLocaleString()}
              </p>
            </div>

            <div className="admin-application-detail-section">
              <h2>Applicant Information</h2>
              <p><strong>Name:</strong> {selectedApplication.applicant?.name || 'Not provided'}</p>
              <p><strong>Email:</strong> {selectedApplication.applicant?.email || 'Not provided'}</p>
              <p><strong>Phone:</strong> {selectedApplication.applicant?.phoneNumber || 'Not provided'}</p>
            </div>

            <div className="admin-application-detail-section">
              <h2>Application Information</h2>
              <p>
                <strong>Type:</strong>{' '}
                {selectedApplication.applicationType === 'new_shop'
                  ? 'New shop registration'
                  : 'Claim existing shop'}
              </p>

              {selectedApplication.applicationType === 'new_shop' && (
                <>
                  <h3>Proposed Shop</h3>
                  {selectedApplication.proposedShopData?.shop && (
                    <>
                      <p><strong>Name:</strong> {selectedApplication.proposedShopData.shop.name}</p>
                      <p><strong>Address:</strong> {selectedApplication.proposedShopData.shop.address}</p>
                      <p><strong>Description:</strong> {selectedApplication.proposedShopData.shop.description || 'Not provided'}</p>
                      <p><strong>Phone:</strong> {selectedApplication.proposedShopData.shop.phoneNumber || 'Not provided'}</p>
                    </>
                  )}
                </>
              )}

              {selectedApplication.applicationType === 'claim_existing' && (
                <>
                  <h3>Shop Being Claimed</h3>
                  <p><strong>Shop:</strong> {selectedApplication.currentShop?.name || selectedApplication.shopName || 'Unavailable'}</p>
                  <p><strong>Address:</strong> {selectedApplication.currentShop?.address || 'Not available'}</p>
                  <p><strong>Description:</strong> {selectedApplication.currentShop?.description || 'Not available'}</p>
                  <p><strong>Phone:</strong> {selectedApplication.currentShop?.phoneNumber || 'Not available'}</p>
                </>
              )}
            </div>

            <div className="admin-application-detail-section">
              <h2>Supporting Evidence</h2>
              {selectedApplication.documents?.length ? (
                <div className="admin-application-documents">
                  {selectedApplication.documents.map((document) => (
                    <div className="admin-application-document" key={document.id}>
                      <div>
                        <strong>{document.originalFilename}</strong>
                        <p>
                          {(document.fileSizeBytes / 1024 / 1024).toFixed(2)} MB
                          {' · '}
                          {document.mimeType}
                        </p>
                      </div>
                      <button
                        className="admin-secondary-button"
                        onClick={() => downloadApplicationEvidence(document.id)}
                      >
                        View evidence
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No evidence documents were attached.</p>
              )}
            </div>

            {selectedApplication.status === 'pending' ||
            selectedApplication.status === 'under_review' ? (
              <div className="admin-application-review-section">
                <h2>Review Decision</h2>

                <label htmlFor="application-decision-reason">
                  Decision reason (visible to applicant when rejected)
                </label>
                <textarea
                  id="application-decision-reason"
                  value={decisionReason}
                  onChange={(event) => setDecisionReason(event.target.value)}
                  maxLength={1000}
                  placeholder="Explain the decision or provide feedback..."
                />

                <label htmlFor="application-admin-notes">
                  Internal admin notes (private)
                </label>
                <textarea
                  id="application-admin-notes"
                  value={adminNotes}
                  onChange={(event) => setAdminNotes(event.target.value)}
                  maxLength={5000}
                  placeholder="Notes for other administrators..."
                />

                <div className="admin-application-actions">
                  {selectedApplication.status === 'pending' && (
                    <button
                      className="admin-secondary-button"
                      disabled={busy}
                      onClick={() => reviewApplication('under_review')}
                    >
                      Mark Under Review
                    </button>
                  )}

                  <button
                    className="admin-primary-button"
                    disabled={busy}
                    onClick={() => reviewApplication('approved')}
                  >
                    Approve Application
                  </button>

                  <button
                    className="admin-danger-button"
                    disabled={busy}
                    onClick={() => reviewApplication('rejected')}
                  >
                    Reject Application
                  </button>
                </div>
              </div>
            ) : (
              <div className="admin-application-detail-section">
                <h2>Review Result</h2>
                <p><strong>Decision reason:</strong> {selectedApplication.decisionReason || 'None provided'}</p>
                <p><strong>Reviewed by:</strong> {selectedApplication.reviewerName || 'Not available'}</p>
                {selectedApplication.reviewedAt && (
                  <p><strong>Reviewed on:</strong> {new Date(selectedApplication.reviewedAt).toLocaleString()}</p>
                )}
              </div>
            )}

            {error && <p className="admin-error">{error}</p>}
            {notice && <p className="admin-notice">{notice}</p>}
          </section>
        </>
      )}

      {screen === 'reviews' && (
        <>
          <SubHeader title="Manage Reviews" onBack={back} />
          <section className="admin-page-content">
            <p className="admin-subtitle">Review customer feedback before it appears publicly.</p>
            <div className="admin-review-summary"><strong>{pendingCount}</strong><span>Pending approval</span></div>
            <div className="admin-review-list">
              {reviews.map((review) => <article className="admin-review-card" key={review.id}>
                <div className="admin-review-top"><div><strong>{review.authorName}</strong><small>{review.shopName}</small></div>
                  <span className={review.status === 'published' ? 'review-published' : 'review-pending'}>
                    {review.status === 'published' ? 'Published' : 'Pending'}</span></div>
                <div className="admin-stars">{'★'.repeat(Number(review.rating) || 0)}<span> {review.rating}.0</span></div>
                <p>{review.comment}</p>
                <div className="admin-review-actions">
                  <button className="admin-secondary-button" onClick={() => moderateReview(review, review.status === 'published' ? 'pending' : 'published')}>
                    {review.status === 'published' ? <><EyeOff size={15} /> Unpublish</> : <><Check size={15} /> Approve</>}</button>
                  <button className="admin-danger-button" onClick={() => deleteReview(review)}><Trash2 size={15} /> Remove feedback</button>
                </div>
              </article>)}
              {!reviews.length && <EmptyState text="No customer reviews yet." />}
            </div>
          </section>
        </>
      )}

      {(error || notice) && <div className={error ? 'admin-toast error' : 'admin-toast'} role="status">
        <span>{error || notice}</span><button onClick={() => { setError(''); setNotice(''); }}><X size={15} /></button></div>}
    </main>
  );
}

function SubHeader({ title, onBack }) {
  return <header className="admin-subheader"><button onClick={onBack} aria-label="Go back"><ArrowLeft size={20} /></button><h1>{title}</h1></header>;
}

function ShopRow({ shop, onOpen, onEdit, onToggle }) {
  return <article className="admin-shop-card">
    <button className="admin-shop-main" onClick={onOpen}>
      {shop.image ? <img src={shop.image} alt="" /> : <div className="admin-shop-placeholder"><WashingMachine size={24} /></div>}
      <span className="admin-shop-info"><strong>{shop.name}</strong><small>{(shop.services || []).join(' · ') || 'Laundry services'}</small>
        <small className="admin-shop-meta"><Star size={12} fill="currentColor" /> {shop.rating || 'New'} · ₱{shop.price}/load</small></span>
    </button>
    <div className="admin-shop-controls"><span className={shop.isActive ? 'status-live' : 'status-hidden'}>{shop.isActive ? 'Published' : 'Hidden'}</span>
      <button onClick={onEdit}>Edit</button><button onClick={onToggle}>{shop.isActive ? 'Hide' : 'Show'}</button></div>
  </article>;
}

function AdminFooter({ active, onNavigate }) {
  return <nav className="admin-footer">
    <button className={active === 'home' ? 'active' : ''} onClick={() => onNavigate('home')}><WashingMachine size={19} />Home</button>
    <button className={active === 'shops' ? 'active' : ''} onClick={() => onNavigate('results')}><Search size={19} />Shops</button>
    <button onClick={() => onNavigate('navigation')}><MapPin size={19} />Map</button>
    <button onClick={() => onNavigate('reviews')}><Star size={19} />Reviews</button>
    <button onClick={() => logoutAccount().then(() => window.location.replace('/login')).catch(() => {})}><ArrowLeft size={19} />Log out</button>
  </nav>;
}

function EmptyState({ text }) {
  return <div className="admin-empty"><CirclePlus size={25} /><p>{text}</p></div>;
}

function MapBackdrop() {
  return <div className="admin-map-backdrop" aria-hidden="true">
    <div className="map-road road-one" /><div className="map-road road-two" />
    <div className="map-road road-three" /><div className="map-road road-four" />
    <div className="map-park park-one" /><div className="map-park park-two" />
    <span className="map-label label-one">NAGA CITY</span><span className="map-label label-two">CENTRO</span>
    <span className="map-label label-three">BICOL</span>
  </div>;
}
