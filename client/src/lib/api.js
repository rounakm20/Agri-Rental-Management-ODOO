const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

let mockHandlerPromise = null;

async function getMockHandler() {
  if (!mockHandlerPromise) {
    mockHandlerPromise = import('../mocks/index.js').then((m) => m.handleMockRequest);
  }
  return mockHandlerPromise;
}

export async function api(method, path, body) {
  const upperMethod = String(method || 'GET').toUpperCase();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  if (USE_MOCK) {
    const handleMock = await getMockHandler();
    return handleMock(upperMethod, normalizedPath, body);
  }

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
