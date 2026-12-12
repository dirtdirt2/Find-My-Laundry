/**
 * Validate the values entered in the login form.
 *
 * @param {{ email: string, password: string }} values
 * @returns {Record<string, string>} Field-specific validation errors.
 */
export function validateLoginForm(values) {
  const errors = {};
  const normalizedEmail = values.email.trim();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!normalizedEmail) {
    errors.email = 'Please enter your email address.';
  } else if (!emailPattern.test(normalizedEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!values.password) {
    errors.password = 'Please enter your password.';
  }

  return errors;
}
