import { useQuery } from '@tanstack/react-query';
import { apiClient, type CobrosVertical } from 'api-client';
import { useAuthStore } from '../store/auth.store';

export type BusinessProductStatus = 'ACTIVE' | 'INACTIVE';

export interface BusinessProductItem {
  id?: string;
  productType: 'DELIVERY' | 'POS' | 'CARTERA_COBRO' | 'CITAS' | 'PREVENTA' | 'COBROS';
  status: BusinessProductStatus;
  maxMobileDevices?: number;
  preventaMonthlyFee?: number | null;
  maxRouteSellers?: number | null;
  routeSellersUsed?: number;
  cobrosVertical?: CobrosVertical | null;
  cobrosMonthlyFee?: number | null;
  maxDevices?: number | null;
  offlineLoginEnabled?: boolean;
  maxOfflineDays?: number | null;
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
    COBROS?: BusinessProductItem | null;
  };
}

export function useMyProducts(enabled: boolean = true) {
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role;
  const userBusiness = user?.business;
  const isPreventista = userRole === 'PREVENTISTA';
  const isSuperAdmin = userRole === 'SUPERADMIN';

  const query = useQuery<MyProductsResponse>({
    queryKey: ['businesses', 'me', 'products', user?.businessId],
    queryFn: async () => {
      const res = await apiClient.get<MyProductsResponse>('/businesses/me/products');
      return res.data;
    },
    enabled: enabled && !isPreventista,
    staleTime: 30000,
    retry: 1,
  });

  const hasLiveProducts = Boolean(query.data?.products);
  const hasSessionProducts =
    Array.isArray(userBusiness?.activeProducts) ||
    typeof userBusiness?.cobrosEnabled === 'boolean';

  const preventaSub = query.data?.products?.PREVENTA;
  const hasPreventa = preventaSub?.status === 'ACTIVE';
  const hasPreventaHistory = Boolean(
    preventaSub?.activatedAt ||
      preventaSub?.deactivatedAt ||
      (preventaSub?.routeSellersUsed ?? 0) > 0,
  );
  const isPreventaReadOnly = Boolean(!hasPreventa && hasPreventaHistory);

  const cobrosSub = query.data?.products?.COBROS;
  const hasCobros = hasLiveProducts
    ? cobrosSub?.status === 'ACTIVE'
    : Boolean(
        userBusiness?.cobrosEnabled ||
          userBusiness?.activeProducts?.includes('COBROS'),
      );
  const cobrosVertical: CobrosVertical | null = hasLiveProducts
    ? ((cobrosSub?.cobrosVertical as CobrosVertical | null) ??
      userBusiness?.cobrosVertical ??
      null)
    : (userBusiness?.cobrosVertical ?? null);

  const rawPosActive = hasLiveProducts
    ? query.data?.products?.POS?.status === 'ACTIVE'
    : Boolean(userBusiness?.activeProducts?.includes('POS'));
  const rawDeliveryActive = hasLiveProducts
    ? query.data?.products?.DELIVERY?.status === 'ACTIVE'
    : Boolean(userBusiness?.activeProducts?.includes('DELIVERY'));

  const isCobrosOnly = Boolean(
    !isSuperAdmin && hasCobros && !rawPosActive && !rawDeliveryActive,
  );

  return {
    ...query,
    hasPreventa,
    hasPreventaHistory,
    isPreventaReadOnly,
    hasCobros,
    cobrosVertical,
    isCobrosOnly,
    hasSessionProducts,
  };
}
