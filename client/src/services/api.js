import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 15000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    // Retry transient network errors or 502/504 Bad Gateway only for idempotent requests
    const method = (error.config?.method || 'get').toLowerCase();
    const isIdempotent = ['get', 'head', 'options'].includes(method);
    const isTransient = !error.response || error.response.status === 502 || error.response.status === 504;
    if (isIdempotent && isTransient) {
      const config = error.config;
      if (config) {
        config.__retryCount = config.__retryCount || 0;
        if (config.__retryCount < 2) {
          config.__retryCount += 1;
          await new Promise(resolve => setTimeout(resolve, 800));
          return api(config);
        }
      }
    }

    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
      return new Promise(() => {});
    }
    return Promise.reject(error);
  }
);

export default api;
