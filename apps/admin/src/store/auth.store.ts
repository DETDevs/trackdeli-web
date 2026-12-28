import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  login as apiLogin,
  switchBranch as apiSwitchBranch,
  type AuthMeResponse,
  type AuthUser,
  type Branch,
} from 'api-client';
import { usePosCartStore } from './posCart.store';
import { clearPreventaSessionCaches } from './preventaCatalogCache.store';
import { usePreventaOrderDraftStore } from './preventaOrderDraft.store';

export type { Branch };

export type User = AuthUser;

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  branches: Branch[];
  sharedCatalogEnabled: boolean;

  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  setTokens: (
    accessToken: string,
    refreshToken: string,
    user?: User | null,
    branches?: Branch[],
  ) => void;
  switchBranch: (businessId: string) => Promise<void>;
  setBranches: (branches: Branch[]) => void;
  syncBusinessFlags: (flags: {
    id?: string;
    sharedCatalogEnabled?: boolean;
    userPermissionsEnabled?: boolean;
  }) => void;
  syncAuthMe: (me: AuthMeResponse) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
      branches: [],
      sharedCatalogEnabled: false,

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
            sharedCatalogEnabled: Boolean(res.user?.business?.sharedCatalogEnabled),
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
            sharedCatalogEnabled: Boolean(res.user?.business?.sharedCatalogEnabled),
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

      syncBusinessFlags: (flags) => {
        set((state) => {
          if (!state.user) return state;
          if (flags.id && state.user.businessId && flags.id !== state.user.businessId) {
            return state;
          }
          const hasShared = flags.sharedCatalogEnabled !== undefined;
          const hasPerms = flags.userPermissionsEnabled !== undefined;
          if (!hasShared && !hasPerms) return state;

          const nextShared = hasShared
            ? Boolean(flags.sharedCatalogEnabled)
            : state.sharedCatalogEnabled;
          const curShared = Boolean(state.user.business?.sharedCatalogEnabled);
          const nextPerms = hasPerms
            ? Boolean(flags.userPermissionsEnabled)
            : Boolean(state.user.business?.userPermissionsEnabled);
          const curPerms = Boolean(state.user.business?.userPermissionsEnabled);

          if (
            state.sharedCatalogEnabled === nextShared &&
            curShared === nextShared &&
            curPerms === nextPerms
          ) {
            return state;
          }
          return {
            sharedCatalogEnabled: nextShared,
            user: {
              ...state.user,
              business: {
                ...(state.user.business || {}),
                ...(hasShared ? { sharedCatalogEnabled: nextShared } : {}),
                ...(hasPerms ? { userPermissionsEnabled: nextPerms } : {}),
              },
            },
          };
        });
      },

      syncAuthMe: (me) => {
        set((state) => {
          if (!state.user) return state;
          if (me.id && state.user.id && me.id !== state.user.id) return state;
          const mergedUser: User = {
            ...state.user,
            ...me,
            business: me.business
              ? { ...(state.user.business || {}), ...me.business }
              : state.user.business,
            permissions: me.permissions ?? state.user.permissions,
          };
          const nextShared =
            me.business?.sharedCatalogEnabled !== undefined
              ? Boolean(me.business.sharedCatalogEnabled)
              : state.sharedCatalogEnabled;
          return {
            user: mergedUser,
            sharedCatalogEnabled: nextShared,
            ...(Array.isArray(me.branches) ? { branches: me.branches } : {}),
          };
        });
      },

      logout: () => {
        localStorage.removeItem('trackdeli_access_token');
        localStorage.removeItem('trackdeli_refresh_token');
        usePosCartStore.getState().clearCart();
        // 439a: Borrar cachés de lectura de preventa (catálogo, clientes, rutas) y el borrador activo en memoria.
        // Los borradores sin terminar en localStorage y los pedidos/visitas offline pendientes NUNCA se borran.
        clearPreventaSessionCaches();
        usePreventaOrderDraftStore.getState().clearActiveDraft();
        // NOTA (Ticket 167b): NO eliminar 'trackdeli_pos_device_id' ni 'trackdeli_pos_device_secret'.
        // El dispositivo web es persistente en el navegador y se reutiliza al volver a iniciar sesión o al cambiar de cajero.
        // Solo se eliminan cuando el API responde DEVICE_REVOKED o DEVICE_INVALID.
        set({
          user: null,
          accessToken: null,
          branches: [],
          sharedCatalogEnabled: false,
          isAuthenticated: false,
        });
      },

      setTokens: (accessToken, refreshToken, user, branches) => {
        localStorage.setItem('trackdeli_access_token', accessToken);
        localStorage.setItem('trackdeli_refresh_token', refreshToken);
        set((state) => {
          const nextUser = user ?? state.user;
          const nextShared =
            user !== undefined && user !== null
              ? Boolean(user.business?.sharedCatalogEnabled)
              : state.sharedCatalogEnabled;
          return {
            accessToken,
            isAuthenticated: true,
            user: nextUser,
            sharedCatalogEnabled: nextShared,
            ...(branches !== undefined ? { branches } : {}),
          };
        });
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        accessToken: state.accessToken,
        isAuthenticated: state.isAuthenticated,
        branches: state.branches,
        sharedCatalogEnabled: state.sharedCatalogEnabled,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.user) {
          state.sharedCatalogEnabled = Boolean(
            state.user.business?.sharedCatalogEnabled ?? state.sharedCatalogEnabled,
          );
        }
      },
    },
  ),
);
