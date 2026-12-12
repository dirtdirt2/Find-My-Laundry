import { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  ShieldCheck,
  WashingMachine,
} from 'lucide-react';

import { loginAccount } from '../../services/api.js';
import '../register-page/RegisterPage.css';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [errors, setErrors] = useState({});
  const [requestError, setRequestError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();

    const normalizedEmail = email.trim();
    const nextErrors = {};

    // Validate the email before contacting the backend.
    if (!normalizedEmail) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    // Password is required for login.
    if (!password) {
      nextErrors.password = 'Please enter your password.';
    }

    setErrors(nextErrors);
    setRequestError('');

    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);

    try {
      await loginAccount(normalizedEmail, password);

      // Successful login: navigate to the authenticated profile.
      window.location.replace('/profile');
    } catch (error) {
      setRequestError(
        error.message || 'Unable to log in. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="register-page">
      <div className="register-page__scroll-area">
        <header className="register-brand">
          <div className="register-brand__mark" aria-hidden="true">
            <WashingMachine size={22} strokeWidth={2.2} />
          </div>

          <span>Find My Laundry</span>
        </header>

        <div className="register-intro">
          <span className="register-eyebrow">
            WELCOME BACK
          </span>

          <h1>Log in to your account</h1>

          <p>
            Sign in to manage your account and discover laundry
            services around you.
          </p>
        </div>

        {requestError && (
          <p className="register-otp-message" role="alert">
            {requestError}
          </p>
        )}

        <form
          className="register-form"
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="register-field">
            <label
              className="register-field__label"
              htmlFor="login-email"
            >
              Email address
            </label>

            <div
              className={`register-field__control ${
                errors.email ? 'register-field__control--error' : ''
              }`}
            >
              <input
                id="login-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setErrors((current) => ({
                    ...current,
                    email: '',
                  }));
                }}
                placeholder="you@example.com"
                autoComplete="username"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={
                  errors.email ? 'login-email-error' : undefined
                }
                required
              />
            </div>

            {errors.email && (
              <p
                className="register-field__error"
                id="login-email-error"
                role="alert"
              >
                {errors.email}
              </p>
            )}
          </div>

          <div className="register-field">
            <label
              className="register-field__label"
              htmlFor="login-password"
            >
              Password
            </label>

            <div
              className={`register-field__control ${
                errors.password ? 'register-field__control--error' : ''
              }`}
            >
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setErrors((current) => ({
                    ...current,
                    password: '',
                  }));
                }}
                placeholder="Enter your password"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password ? 'login-password-error' : undefined
                }
                required
              />

              <button
                className="register-field__visibility"
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword
                  ? <EyeOff size={18} />
                  : <Eye size={18} />}
              </button>
            </div>

            {errors.password && (
              <p
                className="register-field__error"
                id="login-password-error"
                role="alert"
              >
                {errors.password}
              </p>
            )}
          </div>

          <button
            className="register-primary-button"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Logging in...' : 'Log in'}
            <ArrowRight size={18} />
          </button>
        </form>

        <p className="register-login-prompt">
          Don't have an account? <a href="/register">Create one</a>
        </p>

        <div className="register-backend-note">
          <ShieldCheck size={18} />

          <p>
            <strong>Secure login:</strong> Your account is
            authenticated through Find My Laundry's secure
            session-based system.
          </p>
        </div>

        <footer className="register-footer">
          <ShieldCheck size={14} />
          <span>Your laundry search starts here.</span>
        </footer>
      </div>
    </main>
  );
}