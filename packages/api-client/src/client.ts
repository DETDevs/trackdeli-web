import axios from 'axios';

const viteEnv = (import.meta as any).env || {};
const RAW_API_BASE = (
  viteEnv.VITE_API_URL ||
  viteEnv.VITE_API_BASE_URL ||
  '/api/v1'
).replace(/\/+$/, '');
const API_BASE_URL = RAW_API_BASE.endsWith('/api/v1') ? RAW_API_BASE : `${RAW_API_BASE}/api/v1`;

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}> = [];

let sendClientPlatformHeader = false;

/**
 * Habilita el envío de la cabecera X-Client-Platform (web-mobile / web-desktop).
 * Por defecto está deshabilitada en api-client y debe activarse
 * exclusivamente desde la app admin (Ticket 167b).
 */
export function setClientPlatformHeaderEnabled(enabled: boolean = true) {
  sendClientPlatformHeader = enabled;
}

export function isClientPlatformHeaderEnabled(): boolean {
  return sendClientPlatformHeader;
}

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.request.use(
  (config) => {
    const accessToken =
      localStorage.getItem('trackdeli_access_token') || localStorage.getItem('sa_access_token');
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }

    if (sendClientPlatformHeader && typeof window !== 'undefined') {
      const isNarrowScreen = window.innerWidth < 768;
      config.headers['X-Client-Platform'] = isNarrowScreen ? 'web-mobile' : 'web-desktop';
    }

    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 402 && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('trackdeli:payment_required', {
          detail: error.response?.data,
        })
      );
    }

    if (
      sendClientPlatformHeader &&
      error.response?.status === 403 &&
      (error.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
        String(error.response?.data?.message || '').toLowerCase().includes('web de administración está deshabilitado')) &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(
        new CustomEvent('trackdeli:web_access_disabled', {
          detail: error.response?.data,
        })
      );
    }

    const errCode = error.response?.data?.code;
    const errMsg = String(error.response?.data?.message || '');

    // 240a/240b ajuste: Si el acceso a la sucursal fue revocado, cerrar sesión de inmediato y redirigir
    if (
      error.response?.status === 401 &&
      (errCode === 'BRANCH_ACCESS_REVOKED' || errMsg.toLowerCase().includes('revocado'))
    ) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('trackdeli_access_token');
        localStorage.removeItem('trackdeli_refresh_token');
        localStorage.removeItem('auth-storage');
        sessionStorage.setItem(
          'branch_revoked_notice',
          'Ya no tenés acceso a esta sucursal. Iniciá sesión de nuevo.'
        );
        try {
          const { useAuthStore } = await import('../../../apps/admin/src/store/auth.store');
          useAuthStore.getState().logout();
        } catch {}
        if (window.location.pathname !== '/login') {
          window.location.href = '/login?reason=branch_revoked';
        }
      }
      return Promise.reject(error);
    }

    if (
      error.response?.status !== 401 ||
      originalRequest._retry ||
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/login') ||
      originalRequest.url?.includes('/auth/change-password')
    ) {
      return Promise.reject(error);
    }

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      })
        .then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        })
        .catch((err) => Promise.reject(err));
    }

    originalRequest._retry = true;
    isRefreshing = true;

    try {
      const refreshToken = localStorage.getItem('trackdeli_refresh_token');

      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      const response = await axios.post(
        `${API_BASE_URL}/auth/refresh`,
        { refreshToken }
      );

      const {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        user: refreshedUser,
        branches: refreshedBranches,
      } = response.data;

      localStorage.setItem('trackdeli_access_token', newAccessToken);
      localStorage.setItem('trackdeli_refresh_token', newRefreshToken);

      try {
        const { useAuthStore } = await import('../../../apps/admin/src/store/auth.store');
        useAuthStore
          .getState()
          .setTokens(newAccessToken, newRefreshToken, refreshedUser, refreshedBranches);

        const { useSocketStore } = await import('../../../apps/admin/src/store/socket.store');
        const socket = useSocketStore.getState().socket;
        if (socket) {
          socket.auth = { token: newAccessToken };
          socket.disconnect().connect();
        }
      } catch {
      }

      processQueue(null, newAccessToken);

      originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
      return apiClient(originalRequest);

    } catch (refreshError) {
      processQueue(refreshError, null);

      localStorage.removeItem('trackdeli_access_token');
      localStorage.removeItem('trackdeli_refresh_token');
      localStorage.removeItem('auth-storage');

      try {
        const { useAuthStore } = await import('../../../apps/admin/src/store/auth.store');
        useAuthStore.getState().logout();
      } catch {
      }

      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }

      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  }
);

export default apiClient;
