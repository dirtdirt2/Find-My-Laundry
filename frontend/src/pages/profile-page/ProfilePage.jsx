import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';

import {
  getProfile,
  updateProfile,
  logoutAccount,
} from '../../services/api.js';

import {
  getProfileInitials,
  validateProfile,
} from './ProfilePage.js';

import './ProfilePage.css';

function ProfileField({
  id,
  label,
  value,
  onChange,
  placeholder,
  icon: Icon,
  error,
  readOnly = false,
}) {
  return (
    <div className="profile-field">
      <label className="profile-field__label" htmlFor={id}>
        {label}
      </label>

      <div
        className={`profile-field__control ${
          error ? 'profile-field__control--error' : ''
        } ${readOnly ? 'profile-field__control--readonly' : ''}`}
      >
        <Icon
          className="profile-field__icon"
          size={17}
          aria-hidden="true"
        />

        <input
          id={id}
          name={id}
          type="text"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          readOnly={readOnly}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>

      {error && (
        <p className="profile-field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [draft, setDraft] = useState(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [noticeType, setNoticeType] = useState('success');

  // Load the authenticated user's profile from the backend.
  useEffect(() => {
    let isActive = true;

    async function loadAuthenticatedProfile() {
      try {
        const response = await getProfile();

        if (!response.user) {
          throw new Error('The backend returned an invalid profile response.');
        }

        const userProfile = {
          fullName: response.user.fullName ?? '',
          email: response.user.email ?? '',
          phoneNumber: response.user.phoneNumber ?? '',
          location: response.user.location ?? '',
        };

        if (isActive) {
          setProfile(userProfile);
          setDraft(userProfile);
        }
      } catch (error) {
        if (!isActive) return;

        if (error.status === 401) {
          window.location.replace('/login');
          return;
        }

        setNotice(error.message || 'Unable to load your profile.');
        setNoticeType('warning');
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    loadAuthenticatedProfile();

    return () => {
      isActive = false;
    };
  }, []);

  const updateField = (field) => (event) => {
    setDraft((current) => ({
      ...current,
      [field]: event.target.value,
    }));

    setErrors((current) => ({
      ...current,
      [field]: '',
    }));

    setNotice('');
  };

  const beginEditing = () => {
    setDraft({ ...profile });
    setErrors({});
    setNotice('');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setDraft({ ...profile });
    setErrors({});
    setNotice('');
    setIsEditing(false);
  };

  // Save profile changes to the authenticated account.
  const handleSubmit = async (event) => {
    event.preventDefault();

    const nextErrors = validateProfile(draft);
    setErrors(nextErrors);
    setNotice('');

    if (Object.keys(nextErrors).length > 0) return;

    setIsSaving(true);

    try {
      const response = await updateProfile(draft);
      const savedUser = response.user;

      const updatedProfile = {
        fullName: savedUser.fullName ?? draft.fullName.trim(),
        email: savedUser.email ?? profile.email,
        phoneNumber: savedUser.phoneNumber ?? draft.phoneNumber.trim(),
        location: savedUser.location ?? draft.location.trim(),
      };

      setProfile(updatedProfile);
      setDraft(updatedProfile);
      setIsEditing(false);

      setNotice(response.message || 'Your profile has been updated.');
      setNoticeType('success');
    } catch (error) {
      if (error.status === 401) {
        window.location.replace('/login');
        return;
      }

      setNotice(error.message || 'Unable to update your profile.');
      setNoticeType('warning');
    } finally {
      setIsSaving(false);
    }
  };

  // End the server-side session and return to the login page.
  const handleLogout = async () => {
    setIsLoggingOut(true);
    setNotice('');

    try {
      await logoutAccount();
      window.location.replace('/login');
    } catch (error) {
      setNotice(error.message || 'Unable to log out. Please try again.');
      setNoticeType('warning');
      setIsLoggingOut(false);
    }
  };

  if (isLoading) {
    return (
      <main className="profile-page">
        <div className="profile-page__scroll-area">
          <p className="profile-notice" role="status">
            Loading your profile...
          </p>
        </div>
      </main>
    );
  }

  if (!profile) {
    return (
      <main className="profile-page">
        <div className="profile-page__scroll-area">
          <header className="profile-page__header">
            <a className="profile-page__back" href="/" aria-label="Back to home">
              <ArrowLeft size={19} />
            </a>
            <h1>My Profile</h1>
            <span className="profile-page__header-spacer" />
          </header>

          <p className="profile-notice profile-notice--warning" role="alert">
            {notice || 'Unable to load your profile.'}
          </p>

          <button
            className="profile-button profile-button--primary"
            type="button"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="profile-page">
      <div className="profile-page__scroll-area">
        <header className="profile-page__header">
          <a className="profile-page__back" href="/" aria-label="Back to home">
            <ArrowLeft size={19} />
          </a>

          <h1>My Profile</h1>

          {!isEditing ? (
            <button
              className="profile-page__header-action"
              type="button"
              onClick={beginEditing}
              aria-label="Edit profile"
            >
              <Pencil size={17} />
            </button>
          ) : (
            <span className="profile-page__header-spacer" aria-hidden="true" />
          )}
        </header>

        <section className="profile-hero" aria-label="Profile overview">
          <div className="profile-avatar-wrap">
            <div
              className="profile-avatar"
              aria-label={`Profile initials ${getProfileInitials(profile.fullName)}`}
            >
              {getProfileInitials(profile.fullName)}
            </div>
          </div>

          <div className="profile-hero__name">
            {profile.fullName || 'Your Name'}
          </div>

          <div className="profile-hero__email">{profile.email}</div>

          <div className="profile-member-pill">
            <ShieldCheck size={13} />
            Find My Laundry account
          </div>
        </section>

        {notice && (
          <p
            className={`profile-notice profile-notice--${noticeType}`}
            role="status"
          >
            {notice}
          </p>
        )}

        <section className="profile-section">
          <div className="profile-section__heading">
            <div>
              <span className="profile-eyebrow">ACCOUNT</span>
              <h2>Personal information</h2>
            </div>

            {!isEditing && (
              <button
                className="profile-edit-link"
                type="button"
                onClick={beginEditing}
              >
                <Pencil size={13} /> Edit
              </button>
            )}
          </div>

          <form className="profile-card" onSubmit={handleSubmit} noValidate>
            <ProfileField
              id="profile-full-name"
              label="Full name"
              value={isEditing ? draft.fullName : profile.fullName}
              onChange={updateField('fullName')}
              placeholder="Enter your full name"
              icon={UserRound}
              error={errors.fullName}
              readOnly={!isEditing}
            />

            <ProfileField
              id="profile-email"
              label="Email address"
              value={profile.email}
              placeholder="you@example.com"
              icon={Mail}
              readOnly
            />

            <ProfileField
              id="profile-phone"
              label="Phone number"
              value={
                isEditing
                  ? draft.phoneNumber
                  : (profile.phoneNumber || 'Not added yet')
              }
              onChange={updateField('phoneNumber')}
              placeholder="e.g. +63 912 345 6789"
              icon={Phone}
              error={errors.phoneNumber}
              readOnly={!isEditing}
            />

            <ProfileField
              id="profile-location"
              label="Location"
              value={
                isEditing
                  ? draft.location
                  : (profile.location || 'Not added yet')
              }
              onChange={updateField('location')}
              placeholder="City or area"
              icon={MapPin}
              error={errors.location}
              readOnly={!isEditing}
            />

            {isEditing ? (
              <div className="profile-form-actions">
                <button
                  className="profile-button profile-button--secondary"
                  type="button"
                  onClick={cancelEditing}
                  disabled={isSaving}
                >
                  <X size={16} /> Cancel
                </button>

                <button
                  className="profile-button profile-button--primary"
                  type="submit"
                  disabled={isSaving}
                >
                  <Check size={16} />
                  {isSaving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            ) : (
              <p className="profile-email-note">
                Your email address is linked to your account and cannot be
                changed through profile editing.
              </p>
            )}
          </form>
        </section>

        <section className="profile-preview-note">
          <ShieldCheck size={17} />
          <p>
            <strong>Account information:</strong> Your profile is retrieved
            from your account and saved directly to the backend.
          </p>
        </section>

        <div className="profile-logout-actions">
          <button
            className="profile-button profile-button--secondary"
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut || isSaving}
          >
            <LogOut size={16} />
            {isLoggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </div>

        <footer className="profile-footer">
          <a href="/orders">View my laundry status</a>
          <a href="/">Back to laundry shops</a>
        </footer>
      </div>
    </main>
  );
}