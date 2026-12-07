import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getOrganizations,
  getOrganization,
  createOrganization,
  deleteOrganization,
  setBusinessOrganization,
  grantOrganizationAccess,
  revokeOrganizationAccess,
  addOrganizationOwner,
  removeOrganizationOwner,
  activateOrganizationSharedCatalog,
  type Organization,
  type OrganizationListItem,
  type SharedCatalogActivationResult,
} from 'api-client';
import toast from 'react-hot-toast';

export const ORGANIZATIONS_KEY = ['superadmin', 'organizations'];

export const useOrganizations = () => {
  return useQuery<OrganizationListItem[]>({
    queryKey: ORGANIZATIONS_KEY,
    queryFn: getOrganizations,
    staleTime: 30000,
  });
};

export const useOrganization = (id?: string | null) => {
  return useQuery<Organization>({
    queryKey: [...ORGANIZATIONS_KEY, id],
    queryFn: () => getOrganization(id!),
    enabled: Boolean(id),
    staleTime: 30000,
  });
};

export const useCreateOrganization = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => createOrganization(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      toast.success('Grupo creado correctamente.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo crear el grupo.');
    },
  });
};

export const useDeleteOrganization = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteOrganization(id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.removeQueries({ queryKey: [...ORGANIZATIONS_KEY, id] });
      toast.success('Grupo eliminado correctamente.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo eliminar el grupo.');
    },
  });
};

export const useSetBusinessOrganization = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      businessId,
      organizationId,
    }: {
      businessId: string;
      organizationId: string | null;
    }) => setBusinessOrganization(businessId, organizationId),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', vars.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-enriched'] });
      toast.success(
        vars.organizationId
          ? 'Sucursal vinculada al grupo.'
          : 'Sucursal quitada del grupo.',
      );
    },
    onError: (err: any) => {
      toast.error(
        err?.response?.data?.message || 'No se pudo actualizar el grupo de la sucursal.',
      );
    },
  });
};

export const useAddOrganizationOwner = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, userId }: { organizationId: string; userId: string }) =>
      addOrganizationOwner(organizationId, userId),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: [...ORGANIZATIONS_KEY, vars.organizationId] });
      toast.success('Dueño asignado al grupo.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo asignar el dueño.');
    },
  });
};

export const useRemoveOrganizationOwner = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, userId }: { organizationId: string; userId: string }) =>
      removeOrganizationOwner(organizationId, userId),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: [...ORGANIZATIONS_KEY, vars.organizationId] });
      toast.success('Dueño quitado del grupo.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo quitar al dueño.');
    },
  });
};

export const useGrantOrganizationAccess = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      organizationId,
      userId,
      businessId,
      role,
    }: {
      organizationId: string;
      userId: string;
      businessId: string;
      role?: string;
    }) => grantOrganizationAccess(organizationId, { userId, businessId, ...(role ? { role } : {}) }),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: [...ORGANIZATIONS_KEY, vars.organizationId] });
      toast.success('Acceso otorgado a la sucursal.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo otorgar acceso a la sucursal.');
    },
  });
};

export const useRevokeOrganizationAccess = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizationId, accessId }: { organizationId: string; accessId: string }) =>
      revokeOrganizationAccess(organizationId, accessId),
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
      queryClient.invalidateQueries({ queryKey: [...ORGANIZATIONS_KEY, vars.organizationId] });
      toast.success('Acceso revocado correctamente.');
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'No se pudo revocar el acceso.');
    },
  });
};

export const useActivateSharedCatalog = () => {
  const queryClient = useQueryClient();
  return useMutation<
    SharedCatalogActivationResult,
    any,
    { organizationId: string; dryRun: boolean }
  >({
    mutationFn: ({ organizationId, dryRun }) =>
      activateOrganizationSharedCatalog(organizationId, dryRun),
    onSuccess: (data, vars) => {
      if (!vars.dryRun) {
        queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
        queryClient.invalidateQueries({ queryKey: [...ORGANIZATIONS_KEY, vars.organizationId] });
        toast.success(
          data.summary.conflictsCount > 0
            ? `Catálogo compartido activado con ${data.summary.conflictsCount} conflicto(s) por revisar.`
            : 'Catálogo compartido activado correctamente.',
        );
      }
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message;
      toast.error(
        Array.isArray(msg)
          ? msg.join(', ')
          : msg || 'No se pudo procesar el catálogo compartido.',
      );
    },
  });
};
