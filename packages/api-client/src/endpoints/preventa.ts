import { apiClient } from '../client';

export interface RouteSeller {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: 'PREVENTISTA' | string;
  isActive: boolean;
  createdAt: string;
}

export interface ListRouteSellersResponse {
  sellers: RouteSeller[];
  used: number;
  max: number;
}

export interface CreateRouteSellerDto {
  name: string;
  email: string;
  phone?: string;
  password?: string;
}

export interface CreateRouteSellerResponse {
  seller: RouteSeller;
  used: number;
  max: number;
  tempPassword?: string;
}

export interface UpdateRouteSellerDto {
  name?: string;
  email?: string;
  phone?: string | null;
  isActive?: boolean;
  password?: string;
}

export interface UpdateRouteSellerResponse {
  seller: RouteSeller;
  used: number;
  max: number;
}

export type PreventaCreditPolicy = 'WARN' | 'BLOCK';

export interface PreventaSettings {
  id?: string;
  businessId?: string;
  defaultDeliveryDaysOffset: number;
  allowSellerPriceEdit: boolean;
  allowSellerDiscounts: boolean;
  creditPolicyOnOverdue: PreventaCreditPolicy;
  creditPolicyOnLimitExceeded: PreventaCreditPolicy;
  allowSellerCreditPayments: boolean;
  allowSellerCreateCustomers: boolean;
  requireGpsOnVisit: boolean;
  allowCreditDeliveryWithoutShift?: boolean;
  preorderNumberPrefix: string;
  reservationExpireDays?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdatePreventaSettingsDto {
  defaultDeliveryDaysOffset?: number;
  allowSellerPriceEdit?: boolean;
  allowSellerDiscounts?: boolean;
  creditPolicyOnOverdue?: PreventaCreditPolicy;
  creditPolicyOnLimitExceeded?: PreventaCreditPolicy;
  allowSellerCreditPayments?: boolean;
  allowSellerCreateCustomers?: boolean;
  requireGpsOnVisit?: boolean;
  allowCreditDeliveryWithoutShift?: boolean;
  preorderNumberPrefix?: string;
  reservationExpireDays?: number | null;
}

export const getPreventaSellers = async (
  businessId?: string,
): Promise<ListRouteSellersResponse> => {
  const res = await apiClient.get<ListRouteSellersResponse>('/pos/preventa/sellers', {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const createPreventaSeller = async (
  dto: CreateRouteSellerDto,
  businessId?: string,
): Promise<CreateRouteSellerResponse> => {
  const res = await apiClient.post<CreateRouteSellerResponse>('/pos/preventa/sellers', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updatePreventaSeller = async (
  id: string,
  dto: UpdateRouteSellerDto,
  businessId?: string,
): Promise<UpdateRouteSellerResponse> => {
  const res = await apiClient.patch<UpdateRouteSellerResponse>(
    `/pos/preventa/sellers/${id}`,
    dto,
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const getPreventaSettings = async (
  businessId?: string,
): Promise<PreventaSettings> => {
  const res = await apiClient.get<PreventaSettings>('/pos/preventa/settings', {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updatePreventaSettings = async (
  dto: UpdatePreventaSettingsDto,
  businessId?: string,
): Promise<PreventaSettings> => {
  const res = await apiClient.patch<PreventaSettings>('/pos/preventa/settings', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};
