import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../lib/apiClient';
import toast from 'react-hot-toast';
import { getApiErrorMessage } from './useCommercial';

export type BusinessProductType = 'DELIVERY' | 'POS' | 'CARTERA_COBRO' | 'CITAS' | 'PREVENTA' | 'COBROS';
export type BusinessProductStatus = 'ACTIVE' | 'INACTIVE';
export type PosVertical = 'RESTAURANTE' | 'RETAIL';
export type CobrosVertical = 'COLEGIO' | 'AGUA' | 'GENERICO';
export type ProductBillingMode = 'WITH_MEMBERSHIP' | 'OWN_PERIOD';

export function getCobrosVerticalLabel(vertical?: CobrosVertical | string | null): string {
  switch (vertical) {
    case 'COLEGIO':
      return 'Colegio';
    case 'AGUA':
      return 'Agua';
    case 'GENERICO':
      return 'Genérico';
    default:
      return 'Colegio';
  }
}

export interface ProductBillingSummary {
  billingMode: ProductBillingMode;
  billingAnchorDay: number | null;
  periodStart: string | null;
  periodEnd: string | null;
  dueDate: string | null;
  graceEndsAt: string | null;
  status: 'VIGENTE' | 'POR_VENCER' | 'EN_GRACIA' | 'VENCIDO' | 'NOT_CONTRACTED' | string;
  daysUntilDue: number | null;
  isActive: boolean;
  isInGrace: boolean;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  nextChargeDate: string | null;
  nextChargeAmount: number | null;
}

export function getProductShortLabel(productType: BusinessProductType): string {
  switch (productType) {
    case 'DELIVERY':
      return 'Delivery';
    case 'POS':
      return 'Sistema POS';
    case 'CARTERA_COBRO':
      return 'Finanzas';
    case 'CITAS':
      return 'Citas';
    case 'PREVENTA':
      return 'Preventa';
    case 'COBROS':
      return 'NEXOL Cobros';
    default:
      return productType;
  }
}

export function getProductLabel(productType: BusinessProductType): string {
  switch (productType) {
    case 'DELIVERY':
      return 'TrackDeli (Delivery)';
    case 'POS':
      return 'Sistema POS';
    case 'CARTERA_COBRO':
      return 'Finanzas';
    case 'CITAS':
      return 'Citas';
    case 'PREVENTA':
      return 'Preventa';
    case 'COBROS':
      return 'NEXOL Cobros';
    default:
      return productType;
  }
}

export type BusinessProductAction =
  | 'ACTIVATED'
  | 'DEACTIVATED'
  | 'DEACTIVATION_BLOCKED'
  | 'DEACTIVATION_FORCED'
  | 'CONFIG_UPDATED';

export interface BusinessProductDeliverySub {
  id?: string;
  productType: 'DELIVERY';
  status: BusinessProductStatus;
  billingMode?: ProductBillingMode;
  ownBillingAnchorDay?: number | null;
  ownPeriodStart?: string | null;
  ownPeriodEnd?: string | null;
  billing?: ProductBillingSummary;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  trialUsedAt?: string | null;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  deliveryMonthlyFee?: number | null;
  commissionRate?: number;
  altCommissionRate?: number;
  altCommissionDistanceKm?: number;
  dispatchTimeoutMin?: number;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductPosSub {
  id?: string;
  productType: 'POS';
  status: BusinessProductStatus;
  billingMode?: ProductBillingMode;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  posVertical?: PosVertical | null;
  salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
  maxDevices?: number | null;
  webAdminEnabled?: boolean;
  webBillingEnabled?: boolean;
  maxWebDevices?: number | null;
  webBillingMonthlyUsd?: number | null;
  trialHours?: number | null;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  posMonthlyFee?: number | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductCarteraSub {
  id?: string;
  productType: 'CARTERA_COBRO';
  status: BusinessProductStatus;
  billingMode?: ProductBillingMode;
  ownBillingAnchorDay?: number | null;
  ownPeriodStart?: string | null;
  ownPeriodEnd?: string | null;
  billing?: ProductBillingSummary;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  trialUsedAt?: string | null;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  carteraMonthlyFee?: number | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductCitasSub {
  id?: string;
  productType: 'CITAS';
  status: BusinessProductStatus;
  billingMode?: ProductBillingMode;
  ownBillingAnchorDay?: number | null;
  ownPeriodStart?: string | null;
  ownPeriodEnd?: string | null;
  billing?: ProductBillingSummary;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  trialUsedAt?: string | null;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  citasMonthlyFee?: number | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductPreventaSub {
  id?: string;
  productType: 'PREVENTA';
  status: BusinessProductStatus;
  readOnly?: boolean;
  billingMode?: ProductBillingMode;
  ownBillingAnchorDay?: number | null;
  ownPeriodStart?: string | null;
  ownPeriodEnd?: string | null;
  billing?: ProductBillingSummary;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  trialUsedAt?: string | null;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  preventaMonthlyFee?: number | null;
  maxRouteSellers?: number | null;
  routeSellersUsed?: number;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductCobrosSub {
  id?: string;
  productType: 'COBROS';
  status: BusinessProductStatus;
  billingMode?: ProductBillingMode;
  ownBillingAnchorDay?: number | null;
  ownPeriodStart?: string | null;
  ownPeriodEnd?: string | null;
  billing?: ProductBillingSummary;
  firstActivatedAt?: string | null;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  trialUsedAt?: string | null;
  autoRenew?: boolean;
  renewalCanceledAt?: string | null;
  cobrosVertical?: CobrosVertical | null;
  cobrosMonthlyFee?: number | null;
  maxDevices?: number | null;
  offlineLoginEnabled?: boolean;
  maxOfflineDays?: number | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessProductsResponse {
  businessId: string;
  businessName: string;
  products: {
    DELIVERY: BusinessProductDeliverySub;
    POS: BusinessProductPosSub;
    CARTERA_COBRO?: BusinessProductCarteraSub;
    CITAS?: BusinessProductCitasSub;
    PREVENTA?: BusinessProductPreventaSub;
    COBROS?: BusinessProductCobrosSub;
  };
}

export interface ActivateProductDto {
  deliveryMonthlyFee?: number;
  commissionRate?: number;
  altCommissionRate?: number;
  altCommissionDistanceKm?: number;
  dispatchTimeoutMin?: number;
  posVertical?: PosVertical;
  posMonthlyFee?: number;
  carteraMonthlyFee?: number;
  citasMonthlyFee?: number;
  preventaMonthlyFee?: number;
  monthlyPrice?: number;
  maxRouteSellers?: number;
  billingMode?: ProductBillingMode;
  startsAt?: string;
  cobrosVertical?: CobrosVertical;
  cobrosMonthlyFee?: number;
  maxDevices?: number;
  offlineLoginEnabled?: boolean;
  maxOfflineDays?: number;
  reason?: string;
}

export interface AddProductDto {
  productType: BusinessProductType;
  monthlyPrice?: number;
  maxRouteSellers?: number;
  billingMode?: ProductBillingMode;
  startsAt?: string;
  trialDays?: number;
  force?: boolean;
  cobrosVertical?: CobrosVertical;
  cobrosMonthlyFee?: number;
  maxDevices?: number;
  offlineLoginEnabled?: boolean;
  maxOfflineDays?: number;
  reason?: string;
}

export interface AddProductResponse {
  status: 'ACTIVE' | string;
  billingMode: ProductBillingMode;
  isTrial?: boolean;
  trialEndsAt?: string | null;
  trialDaysLeft?: number | null;
  postTrialBillingMode?: ProductBillingMode | null;
  message: string;
  subscription: {
    id: string;
    productType: BusinessProductType;
    firstActivatedAt?: string | null;
    monthlyPrice?: number | null;
    preventaMonthlyFee?: number | null;
    maxRouteSellers?: number | null;
    ownBillingAnchorDay?: number | null;
    ownPeriodStart?: string | null;
    ownPeriodEnd?: string | null;
    trialEndsAt?: string | null;
    trialDaysLeft?: number | null;
  };
  billing?: ProductBillingSummary | null;
}

export interface UpdateProductConfigDto {
  monthlyPrice?: number;
  deliveryMonthlyFee?: number;
  carteraMonthlyFee?: number;
  citasMonthlyFee?: number;
  preventaMonthlyFee?: number;
  maxRouteSellers?: number;
  cobrosVertical?: CobrosVertical;
  cobrosMonthlyFee?: number;
  maxDevices?: number;
  offlineLoginEnabled?: boolean;
  maxOfflineDays?: number;
  reason?: string;
}

export interface DeactivateProductDto {
  reason?: string;
}

export interface CancelRenewalDto {
  reason?: string;
}

export interface DeactivateNowProductDto {
  reason: string;
}

export interface BusinessProductAuditLogItem {
  id: string;
  businessId: string;
  productType: BusinessProductType;
  action: BusinessProductAction;
  performedBy: string;
  reason: string | null;
  metadata: any | null;
  createdAt: string;
}

export interface DeactivationConflictDetails {
  activeOrders?: number;
  activeDispatches?: number;
  openCashRegisters?: number;
  pendingCreditAccounts?: number;
  pendingAppointments?: number;
  [key: string]: any;
}

export interface DeactivationConflictError {
  statusCode: number;
  message: string;
  error: string;
  details?: DeactivationConflictDetails;
}

export function useBusinessProducts(businessId: string) {
  return useQuery<BusinessProductsResponse>({
    queryKey: ['superadmin-business-products', businessId],
    queryFn: async () => {
      const { data } = await apiClient.get(`/businesses/${businessId}/products`);
      return data;
    },
    enabled: !!businessId,
    refetchInterval: 15000,
  });
}

export function useBusinessProductAuditLog(
  businessId: string,
  productType: BusinessProductType | null,
  enabled = true
) {
  return useQuery<BusinessProductAuditLogItem[]>({
    queryKey: ['superadmin-product-audit-log', businessId, productType],
    queryFn: async () => {
      if (!productType) return [];
      const { data } = await apiClient.get(
        `/businesses/${businessId}/products/${productType}/audit-log`
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: !!businessId && !!productType && enabled,
  });
}

export function useAddProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      dto,
    }: {
      businessId: string;
      dto: AddProductDto;
    }): Promise<AddProductResponse> => {
      const { data } = await apiClient.post<AddProductResponse>(
        `/businesses/${businessId}/products`,
        dto
      );
      return data;
    },
    onSuccess: (data, variables) => {
      const label = getProductShortLabel(variables.dto.productType);
      toast.success(data?.message || `${label} agregado correctamente`);
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.dto.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-memberships', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-membership-preview', variables.businessId],
      });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-unified-payments'] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'No se pudo agregar el producto'));
    },
  });
}

export function useUpdateProductConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      productType,
      dto,
    }: {
      businessId: string;
      productType: BusinessProductType;
      dto: UpdateProductConfigDto;
    }) => {
      const { data } = await apiClient.patch(
        `/businesses/${businessId}/products/${productType}`,
        dto
      );
      return data;
    },
    onSuccess: (data, variables) => {
      const label = getProductShortLabel(variables.productType);
      toast.success(data?.message || `Configuración de ${label} actualizada`);
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'No se pudo actualizar la configuración del producto'));
    },
  });
}

export function useActivateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      productType,
      dto,
    }: {
      businessId: string;
      productType: BusinessProductType;
      dto: ActivateProductDto;
    }) => {
      const { data } = await apiClient.post(
        `/businesses/${businessId}/products/${productType}/activate`,
        dto
      );
      return data;
    },
    onSuccess: (_, variables) => {
      const label = getProductLabel(variables.productType);
      toast.success(`Producto ${label} activado / configurado con éxito`);
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses'],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses-summary'],
      });
    },
    onError: (err: any) => {
      toast.error(getApiErrorMessage(err, 'Error al activar el producto'));
    },
  });
}

export function useDeactivateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      productType,
      force = false,
      reason,
    }: {
      businessId: string;
      productType: BusinessProductType;
      force?: boolean;
      reason?: string;
    }) => {
      const params = force ? { force: 'true' } : {};
      const { data } = await apiClient.post(
        `/businesses/${businessId}/products/${productType}/deactivate`,
        { reason },
        { params }
      );
      return data;
    },
    onSuccess: (data, variables) => {
      const label = getProductLabel(variables.productType);
      if (data?.forced) {
        toast.success(`Producto ${label} desactivado de forma forzada`);
      } else {
        toast.success(`Producto ${label} desactivado con éxito`);
      }
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses'],
      });
    },
  });
}

export function useCancelProductRenewal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      productType,
      dto,
    }: {
      businessId: string;
      productType: BusinessProductType;
      dto?: CancelRenewalDto;
    }) => {
      const { data } = await apiClient.post(
        `/businesses/${businessId}/products/${productType}/cancel-renewal`,
        dto || {}
      );
      return data;
    },
    onSuccess: (_, variables) => {
      const label = getProductLabel(variables.productType);
      toast.success(
        `Renovación de ${label} cancelada. El servicio seguirá activo hasta su vencimiento.`
      );
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-memberships', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses'],
      });
    },
    onError: (err: any) => {
      toast.error(
        err.response?.data?.message || 'Error al cancelar la renovación del producto'
      );
    },
  });
}

export function useDeactivateNowProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      businessId,
      productType,
      dto,
    }: {
      businessId: string;
      productType: BusinessProductType;
      dto: DeactivateNowProductDto;
    }) => {
      const { data } = await apiClient.post(
        `/businesses/${businessId}/products/${productType}/deactivate-now`,
        dto
      );
      return data;
    },
    onSuccess: (_, variables) => {
      const label = getProductLabel(variables.productType);
      toast.success(`Producto ${label} desactivado de forma inmediata.`);
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-products', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business-memberships', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-product-audit-log', variables.businessId, variables.productType],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-business', variables.businessId],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses'],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin-businesses-summary'],
      });
      queryClient.invalidateQueries({
        queryKey: ['superadmin', 'summary'],
      });
    },
    onError: (err: any) => {
      toast.error(
        getApiErrorMessage(err, 'Error al ejecutar el corte inmediato del producto')
      );
    },
  });
}

