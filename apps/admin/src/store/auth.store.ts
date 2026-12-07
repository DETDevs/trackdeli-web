import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { login as apiLogin, switchBranch as apiSwitchBranch, type Branch } from 'api-client';
import { usePosCartStore } from './posCart.store';

export type { Branch };

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  businessId: string;
  isOrgOwner?: boolean;
  organizationId?: string | null;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  branches: Branch[];

  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  switchBranch: (businessId: string) => Promise<void>;
  setBranches: (branches: Branch[]) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      branches: [],

      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const res = await apiLogin(email, password);
          localStorage.setItem('trackdeli_access_token', res.accessToken);
          localStorage.setItem('trackdeli_refresh_token', res.refreshToken);
          set({
            user: res.user,
            accessToken: res.accessToken,
            branches: res.branches || [],
            isAuthenticated: true,
            isLoading: false,
          });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      switchBranch: async (businessId: string) => {
        set({ isLoading: true });
        try {
          const res = await apiSwitchBranch(businessId);
          localStorage.setItem('trackdeli_access_token', res.accessToken);
          localStorage.setItem('trackdeli_refresh_token', res.refreshToken);
          set({
            user: res.user,
            accessToken: res.accessToken,
            branches: res.branches || [],
            isAuthenticated: true,
            isLoading: false,
          });
        } catch (error) {
          set({ isLoading: false });
          throw error;
        }
      },

      setBranches: (branches: Branch[]) => {
        set({ branches });
      },

      logout: () => {
        localStorage.removeItem('trackdeli_access_token');
        localStorage.removeItem('trackdeli_refresh_token');
        usePosCartStore.getState().clearCart();
        // NOTA (Ticket 167b): NO eliminar 'trackdeli_pos_device_id' ni 'trackdeli_pos_device_secret'.
        // El dispositivo web es persistente en el navegador y se reutiliza al volver a iniciar sesión o al cambiar de cajero.
        // Solo se eliminan cuando el API responde DEVICE_REVOKED o DEVICE_INVALID.
        set({ user: null, accessToken: null, branches: [], isAuthenticated: false });
      },

      setTokens: (accessToken, refreshToken) => {
        localStorage.setItem('trackdeli_access_token', accessToken);
        localStorage.setItem('trackdeli_refresh_token', refreshToken);
        set({ accessToken, isAuthenticated: true });
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({ 
        user: state.user,
        accessToken: state.accessToken,
        isAuthenticated: state.isAuthenticated,
        branches: state.branches,
      }),
    }
  )
);
