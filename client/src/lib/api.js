const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
// Demo data for every page, but login goes to the real backend
const REAL_LOGIN = USE_MOCK && import.meta.env.VITE_REAL_LOGIN === 'true';
const LOGIN_PATHS = ['/login', '/signup', '/me', '/logout'];
// The same for the farmer's booking: prices, land units, rent form and track page
const REAL_BOOKING = import.meta.env.VITE_REAL_BOOKING === 'true';
const BOOKING_PATHS = /^\/public\/(services|land-units|rent|track\/[^/]+)$/;
// A farmer's own bookings live with the account
const isFarmerPath = (path) => REAL_LOGIN && path.startsWith('/my/');
// With both on, the Tickets, Bookings, Schedule, My Jobs and Bills pages use saved data. Other pages still
// need the demo ones, so a page asks for this with { real: true }.
export const REAL_STAFF_BOOKINGS = REAL_LOGIN && REAL_BOOKING;

let mockHandlerPromise = null;

async function getMockHandler() {
  if (!mockHandlerPromise) {
    mockHandlerPromise = import('../mocks/index.js').then((m) => m.handleMockRequest);
  }
  return mockHandlerPromise;
}

// The demo pages check their own demo session, so keep it on the same user
async function syncMockSession(user) {
  const { getStore, setSessionUser } = await import('../mocks/store.js');
  setSessionUser(user ? getStore().users.find((u) => u.phone === user.phone)?.id : null);
}

export async function api(method, path, body, { real = false } = {}) {
  const upperMethod = String(method || 'GET').toUpperCase();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (REAL_LOGIN && LOGIN_PATHS.includes(normalizedPath)) {
    try {
      const user = await callBackend(upperMethod, normalizedPath, body);
      await syncMockSession(user);
      return user;
    } catch (err) {
      await syncMockSession(null);
      throw err;
    }
  }

  const isReal =
    real ||
    isFarmerPath(normalizedPath) ||
    (REAL_BOOKING && BOOKING_PATHS.test(normalizedPath)) ||
    (REAL_STAFF_BOOKINGS && normalizedPath.startsWith('/public/bill/'));
  if (USE_MOCK && !isReal) {
    const handleMock = await getMockHandler();
    return handleMock(upperMethod, normalizedPath, body);
  }

  return callBackend(upperMethod, normalizedPath, body);
}

async function callBackend(upperMethod, normalizedPath, body) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const options = {
    method: upperMethod,
    credentials: 'include',
    headers: {},
  };

  if (body !== undefined && body !== null && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    if (isFormData) {
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }

  let res;
  try {
    res = await fetch(`/api${normalizedPath}`, options);
  } catch {
    throw { status: 0, message: 'Network error. Please check your connection and try again.' };
  }

  if (res.status === 204) {
    return null;
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    throw {
      status: res.status,
      message: data?.error || data?.message || `Request failed (${res.status})`,
    };
  }

  return data;
}
