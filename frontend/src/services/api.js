const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api')
  .replace(/\/$/, '');

async function request(path, options = {}) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        ...(
          options.body &&
          !(typeof FormData !== 'undefined' && options.body instanceof FormData)
            ? { 'Content-Type': 'application/json' }
            : {}
        ),
        ...options.headers,
      },
    });
  } catch {
    throw new Error('Cannot connect to the backend. Make sure the API server is running.');
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      payload.error || payload.message || (Array.isArray(payload.errors) ? payload.errors[0]?.msg : null) || `Request failed with status ${response.status}.`
    );

    error.status = response.status;
    throw error;
  }

  return payload;
}


// Laundry shop API
export function getLaundryShops() {
  return request('/shops');
}

export function discoverLaundryShops(latitude, longitude) {
  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
  });

  return request(`/shops/discover?${params.toString()}`);
}

export function getLaundryShop(id) {
  return request(`/shops/${encodeURIComponent(id)}`);
}

// Customer reviews and laundry-order tracking APIs
export function getMyShopReview(shopId) {
  return request(`/shops/${encodeURIComponent(shopId)}/reviews/mine`);
}

export function createShopReview(shopId, review) {
  return request(`/shops/${encodeURIComponent(shopId)}/reviews`, {
    method: 'POST',
    body: JSON.stringify(review),
  });
}

export function updateMyShopReview(shopId, review) {
  return request(`/shops/${encodeURIComponent(shopId)}/reviews/mine`, {
    method: 'PUT',
    body: JSON.stringify(review),
  });
}

export function deleteMyShopReview(shopId) {
  return request(`/shops/${encodeURIComponent(shopId)}/reviews/mine`, {
    method: 'DELETE',
  });
}

export function getMyLaundryOrders() {
  return request('/orders');
}

// Registration and email verification API
export function registerAccount(values) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(values),
  });
}

export function resendEmailOtp(email) {
  return request('/auth/resend-otp', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function verifyEmailOtp(email, code) {
  return request('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  });
}

// Session authentication API
export function loginAccount(email, password) {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function getCurrentUser() {
  return request('/auth/me');
}

export function logoutAccount() {
  return request('/auth/logout', {
    method: 'POST',
  });
}

// Authenticated profile API
export function getProfile() {
  return request('/profile');
}

export function updateProfile(profile) {
  return request('/profile', {
    method: 'PUT',
    body: JSON.stringify({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber,
      location: profile.location,
    }),
  });
}

// Laundry shop ownership applications API
export function getClaimableLaundryShops() {
  return request('/shops/claimable');
}

export function getMyOwnerApplications() {
  return request('/owner-applications');
}

export function submitOwnerApplication(formData) {
  return request('/owner-applications', {
    method: 'POST',
    body: formData,
  });
}

// Admin API
export function adminRequest(path, method = 'GET', body) {
  return request(`/admin${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
}

export function adminUpload(path, formData) {
  return request(`/admin${path}`, {
    method: 'POST',
    body: formData,
  });
}
