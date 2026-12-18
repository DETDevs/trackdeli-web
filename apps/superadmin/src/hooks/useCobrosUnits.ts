import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../lib/apiClient';
import type { CobrosVertical } from './useBusinessProducts';

export interface CobrosUnitItem {
  id: string;
  businessId: string;
  code: string;
  name: string;
  verticalType: CobrosVertical;
  receiptTitle: string | null;
  receiptAddress: string | null;
  receiptPhone: string | null;
  receiptTaxId: string | null;
  receiptPrefix: string;
  receiptFooter: string | null;
  lastReceiptNumber: number;
  lastStudentNumber: number;
  studentPrefix: string;
  policyOverrides: Record<string, any> | null;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CobrosUnitsListResponse {
  cobrosMultiUnitEnabled: boolean;
  data: CobrosUnitItem[];
  total: number;
}

export interface CreateCobrosUnitInput {
  code?: string;
  name: string;
  verticalType: CobrosVertical;
  receiptTitle?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptTaxId?: string | null;
  receiptPrefix: string;
  receiptFooter?: string | null;
  studentPrefix?: string;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface UpdateCobrosUnitInput {
  name?: string;
  verticalType?: CobrosVertical;
  receiptTitle?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptTaxId?: string | null;
  receiptPrefix?: string;
  receiptFooter?: string | null;
  studentPrefix?: string;
  isDefault?: boolean;
  sortOrder?: number;
  isActive?: boolean;
}

export function extractCobrosApiError(err: any, fallback: string): string {
  const raw = err?.response?.data?.message;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.map((item) => String(item)).join('. ');
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

export function useCobrosUnits(
  businessId: string,
  enabled: boolean,
  includeInactive: boolean = true,
) {
  return useQuery<CobrosUnitsListResponse>({
    queryKey: ['superadmin-cobros-units', businessId, includeInactive],
    queryFn: async () => {
      const { data } = await apiClient.get<CobrosUnitsListResponse>('/cobros/units', {
        params: {
          businessId,
          ...(includeInactive ? { includeInactive: 'true' } : {}),
        },
      });
      return data;
    },
    enabled: Boolean(businessId) && enabled,
    staleTime: 15_000,
    retry: 1,
  });
}

export function useCreateCobrosUnit(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateCobrosUnitInput) => {
      const { data } = await apiClient.post<CobrosUnitItem>('/cobros/units', dto, {
        params: { businessId },
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['superadmin-cobros-units', businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', businessId] });
    },
  });
}

export function useUpdateCobrosUnit(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ unitId, dto }: { unitId: string; dto: UpdateCobrosUnitInput }) => {
      const { data } = await apiClient.patch<CobrosUnitItem>(`/cobros/units/${unitId}`, dto, {
        params: { businessId },
      });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['superadmin-cobros-units', businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', businessId] });
    },
  });
}
