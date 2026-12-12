import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api'),
  timeout: 15000,
});

export function setAccessToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = 'Bearer ' + token;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function apiMessage(error) {
  if (!error.response && (error.request || error.code === 'ERR_NETWORK')) {
    return 'Could not reach Eventline. Check your connection and try again.';
  }
  if (error.response?.status === 401 && error.config?.headers?.Authorization) {
    return 'Your session expired. Sign in again.';
  }
  return error.response?.data?.message || error.message || 'Something went wrong. Try again.';
}

export function onInvalidSession(clearSession) {
  const interceptor = api.interceptors.response.use(undefined, (error) => {
    const sent = error.config?.headers?.Authorization;
    if (error.response?.status === 401 && sent && sent === api.defaults.headers.common.Authorization) {
      clearSession();
    }
    return Promise.reject(error);
  });

  return () => api.interceptors.response.eject(interceptor);
}
