import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getAdminUsers,
  createAdminUser,
  resetAdminUserPassword,
  updateAdminUserStatus,
  updatePosUser,
  parseApiError,
  apiClient,
  type AdminUser,
  type CreateAdminUserDto,
  type ResetAdminUserPasswordDto,
  type UpdateAdminUserStatusDto,
} from 'api-client';
import { toast } from 'react-hot-toast';

export const ADMIN_USERS_QUERY_KEY = ['admin-users'];
export const USER_QUOTA_QUERY_KEY = ['pos-users-quota'];
export const POS_USERS_QUERY_KEY = ['pos', 'users'];

export interface UserQuotaUsage {
  used: number;
  base: number;
  extra: number;
  limit: number;
  remaining: number;
}

export const useAdminUsers = (enabled: boolean = true) => {
  return useQuery<AdminUser[]>({
    queryKey: ADMIN_USERS_QUERY_KEY,
    queryFn: () => getAdminUsers(),
    staleTime: 30000,
    enabled,
  });
};

export const useUserQuota = (enabled: boolean = true) => {
  return useQuery<{ users: AdminUser[]; usage: UserQuotaUsage }>({
    queryKey: USER_QUOTA_QUERY_KEY,
    queryFn: async () => {
      const res = await apiClient.get('/pos/users');
      return res.data;
    },
    staleTime: 30000,
    enabled,
    retry: 1,
  });
};

export const useCreateAdminUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateAdminUserDto) => createAdminUser(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: USER_QUOTA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POS_USERS_QUERY_KEY });
      toast.success('Usuario creado correctamente.');
    },
    onError: (error: any) => {
      toast.error(parseApiError(error, 'Error al crear el usuario.'));
    },
  });
};

export const useUpdatePosUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { name?: string; phone?: string; role?: string };
    }) => updatePosUser(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: USER_QUOTA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POS_USERS_QUERY_KEY });
      toast.success('Usuario actualizado correctamente.');
    },
    onError: (error: any) => {
      toast.error(parseApiError(error, 'No se pudo actualizar el usuario.'));
    },
  });
};

export const useResetAdminUserPassword = () => {
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: ResetAdminUserPasswordDto }) =>
      resetAdminUserPassword(id, data),
    onSuccess: () => {
      toast.success('Contraseña actualizada correctamente.');
    },
    onError: (error: any) => {
      toast.error(parseApiError(error, 'Error al actualizar la contraseña.'));
    },
  });
};

export const useUpdateAdminUserStatus = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateAdminUserStatusDto }) =>
      updateAdminUserStatus(id, data),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ADMIN_USERS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: USER_QUOTA_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: POS_USERS_QUERY_KEY });
      toast.success(
        updated.isActive
          ? 'Usuario activado correctamente.'
          : 'Usuario desactivado correctamente.'
      );
    },
    onError: (error: any) => {
      toast.error(parseApiError(error, 'Error al cambiar el estado del usuario.'));
    },
  });
};
