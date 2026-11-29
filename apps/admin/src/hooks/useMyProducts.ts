import { useQuery } from '@tanstack/react-query';
import { apiClient } from 'api-client';
import { useAuthStore } from '../store/auth.store';

export type BusinessProductStatus = 'ACTIVE' | 'INACTIVE';

export interface BusinessProductItem {
  id?: string;
  productType: 'DELIVERY' | 'POS' | 'CARTERA_COBRO' | 'CITAS' | 'PREVENTA';
  status: BusinessProductStatus;
  maxMobileDevices?: number;
  preventaMonthlyFee?: number | null;
  maxRouteSellers?: number | null;
  routeSellersUsed?: number;
  activatedAt?: string | null;
  deactivatedAt?: string | null;
  [key: string]: any;
}

export interface MyProductsResponse {
  businessId: string;
  businessName: string;
  products: {
    DELIVERY?: BusinessProductItem | null;
    POS?: BusinessProductItem | null;
    CARTERA_COBRO?: BusinessProductItem | null;
    CITAS?: BusinessProductItem | null;
    PREVENTA?: BusinessProductItem | null;
  };
}

export function useMyProducts(enabled: boolean = true) {
  const userRole = useAuthStore((s) => s.user?.role);
  const isPreventista = userRole === 'PREVENTISTA';

  const query = useQuery<MyProductsResponse>({
    queryKey: ['businesses', 'me', 'products'],
    queryFn: async () => {
      const res = await apiClient.get<MyProductsResponse>('/businesses/me/products');
      return res.data;
    },
    enabled: enabled && !isPreventista,
    staleTime: 30000,
    retry: 1,
  });

  const preventaSub = query.data?.products?.PREVENTA;
  const hasPreventa = preventaSub?.status === 'ACTIVE';
  const hasPreventaHistory = Boolean(
    preventaSub?.activatedAt ||
      preventaSub?.deactivatedAt ||
      (preventaSub?.routeSellersUsed ?? 0) > 0,
  );
  const isPreventaReadOnly = Boolean(!hasPreventa && hasPreventaHistory);

  return {
    ...query,
    hasPreventa,
    hasPreventaHistory,
    isPreventaReadOnly,
  };
}
