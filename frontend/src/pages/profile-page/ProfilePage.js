/** Validate editable profile fields before sending them to the API. */
export function validateProfile(profile) {
  const errors = {};

  const fullName = String(profile.fullName ?? '').trim();
  const phoneNumber = String(profile.phoneNumber ?? '').trim();
  const location = String(profile.location ?? '').trim();

  if (!fullName) {
    errors.fullName = 'Please enter your full name.';
  } else if (fullName.length < 2 || fullName.length > 100) {
    errors.fullName = 'Your name must be between 2 and 100 characters.';
  }

  if (phoneNumber && !/^\+?[0-9\s().-]{7,20}$/.test(phoneNumber)) {
    errors.phoneNumber = 'Please enter a valid phone number.';
  }

  if (location.length > 160) {
    errors.location = 'Location must not exceed 160 characters.';
  }

  return errors;
}

/** Generate up to two initials for the profile avatar. */
export function getProfileInitials(fullName) {
  const words = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) return 'U';

  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}