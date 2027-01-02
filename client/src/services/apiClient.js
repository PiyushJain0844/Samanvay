import axios from 'axios';

const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const apiBaseUrl = rawApiBaseUrl.replace(/\/+$/, '') || '/api/v1';

let unauthorizedHandler = null;

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

export function extractApiError(error) {
  if (!error) {
    return { status: 0, code: 'UNKNOWN_ERROR', message: 'An unexpected error occurred.', errors: [] };
  }

  if (error.response) {
    const { status, data } = error.response;
    return {
      status,
      code: data?.code || data?.error?.code || 'REQUEST_ERROR',
      message:
        data?.message ||
        data?.error?.message ||
        (status === 401
          ? 'Your session has expired. Please sign in again.'
          : status === 403
            ? 'You do not have permission to perform this action.'
            : status >= 500
              ? 'Server error occurred. Please try again later.'
              : 'Request failed. Please check your input.'),
      errors: Array.isArray(data?.errors) ? data.errors : [],
    };
  }

  if (error.request) {
    return {
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the Samanvay server. Check your connection and try again.',
      errors: [],
    };
  }

  return {
    status: 0,
    code: 'CLIENT_ERROR',
    message: error.message || 'An unexpected error occurred.',
    errors: [],
  };
}

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    const isAuthProbeOrLogin =
      url.includes('/auth/login') || url.includes('/auth/me') || url.includes('/auth/logout');

    if (status === 401 && !isAuthProbeOrLogin && unauthorizedHandler) {
      unauthorizedHandler(extractApiError(error));
    }

    return Promise.reject(error);
  }
);

export async function checkApiHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}
