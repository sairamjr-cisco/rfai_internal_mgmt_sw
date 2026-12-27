const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  constructor(message, { status = 0, isNetworkError = false, detail = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.detail = detail;
  }
}

export async function apiRequest(
  endpoint,
  { method = 'GET', body = undefined, idempotencyKey = null, headers = {} } = {}
) {
  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const token = localStorage.getItem('rfai_token');

  const reqHeaders = {
    ...headers,
  };

  if (body !== undefined && !(body instanceof FormData)) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }
  if (idempotencyKey) {
    reqHeaders['Idempotency-Key'] = idempotencyKey;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    });
  } catch (err) {
    throw new ApiError(
      `Unable to reach RFAI backend at ${API_BASE_URL}. Ensure FastAPI is running on port 8000.`,
      { status: 0, isNetworkError: true, detail: err?.message }
    );
  }

  if (response.status === 401) {
    localStorage.removeItem('rfai_token');
    localStorage.removeItem('rfai_user');
    if (typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }
    let msg = 'Session expired or invalid credentials.';
    try {
      const data = await response.json();
      if (data?.detail) msg = data.detail;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(msg, { status: 401 });
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const detail =
      (data && typeof data === 'object' && (data.detail || data.message)) ||
      (typeof data === 'string' && data) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(typeof detail === 'string' ? detail : JSON.stringify(detail), {
      status: response.status,
      detail,
    });
  }

  return data;
}

export { API_BASE_URL };
