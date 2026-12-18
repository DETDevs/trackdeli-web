import { apiClient } from '../client';

export type CobrosVertical = 'COLEGIO' | 'AGUA' | 'GENERICO';
export type CobrosLateFeeType = 'FIXED' | 'PERCENT';
export type CobrosLateFeeMode = 'ONCE_PER_CHARGE' | 'MONTHLY_ACCUMULATIVE';
export type CobrosLateFeeAppliesTo = 'TUITION_ONLY' | 'TUITION_AND_ENROLLMENT' | 'ALL';
export type CobrosPartialPaymentOrder = 'LATE_FEE_FIRST' | 'PRINCIPAL_FIRST';
export type CobrosChargeSelection = 'OLDEST_FIRST' | 'FREE';
export type CobrosSiblingDiscountType = 'PERCENT' | 'FIXED';

export interface CobrosUnitSummary {
  id: string;
  code: string;
  name: string;
  verticalType: CobrosVertical;
  receiptPrefix: string;
  studentPrefix: string;
  isDefault: boolean;
  sortOrder: number;
}

export interface CobrosUnitPolicyOverrides {
  // Mora
  lateFeeEnabled?: boolean;
  graceDays?: number;
  lateFeeType?: CobrosLateFeeType;
  lateFeeValue?: number;
  lateFeeMode?: CobrosLateFeeMode;
  lateFeeMaxAmount?: number | null;
  lateFeeAppliesTo?: CobrosLateFeeAppliesTo;
  allowLateFeeWaiver?: boolean;
  // Abonos
  allowPartialPayments?: boolean;
  partialPaymentOrder?: CobrosPartialPaymentOrder;
  chargeSelection?: CobrosChargeSelection;
  // Descuentos
  discountsEnabled?: boolean;
  siblingDiscountEnabled?: boolean;
  siblingDiscountType?: CobrosSiblingDiscountType;
  siblingDiscountValue?: number;
  siblingDiscountAppliesFrom?: number;
}

export interface CobrosUnit {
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
  policyOverrides: CobrosUnitPolicyOverrides | null;
  isDefault: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CobrosUnitsListResponse {
  cobrosMultiUnitEnabled: boolean;
  data: CobrosUnit[];
  total: number;
}

export interface CreateCobrosUnitDto {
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
  policyOverrides?: CobrosUnitPolicyOverrides | null;
  isDefault?: boolean;
  sortOrder?: number;
}

export interface UpdateCobrosUnitDto {
  name?: string;
  verticalType?: CobrosVertical;
  receiptTitle?: string | null;
  receiptAddress?: string | null;
  receiptPhone?: string | null;
  receiptTaxId?: string | null;
  receiptPrefix?: string;
  receiptFooter?: string | null;
  studentPrefix?: string;
  policyOverrides?: CobrosUnitPolicyOverrides | null;
  isDefault?: boolean;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CobrosSettings {
  id: string;
  businessId: string;
  // Mora
  lateFeeEnabled: boolean;
  graceDays: number;
  lateFeeType: CobrosLateFeeType;
  lateFeeValue: number;
  lateFeeMode: CobrosLateFeeMode;
  lateFeeMaxAmount: number | null;
  lateFeeAppliesTo: CobrosLateFeeAppliesTo;
  allowLateFeeWaiver: boolean;
  // Abonos
  allowPartialPayments: boolean;
  partialPaymentOrder: CobrosPartialPaymentOrder;
  chargeSelection: CobrosChargeSelection;
  // Métodos de pago
  acceptCashNio: boolean;
  acceptCashUsd: boolean;
  acceptTransfer: boolean;
  allowMixedCurrency: boolean;
  // Descuentos
  discountsEnabled: boolean;
  siblingDiscountEnabled: boolean;
  siblingDiscountType: CobrosSiblingDiscountType;
  siblingDiscountValue: number;
  siblingDiscountAppliesFrom: number;
  // Recibo
  receiptPrefix: string;
  receiptFooter: string | null;
  // Multi-unidad (388d)
  cobrosMultiUnitEnabled?: boolean;
  cobrosUnits?: CobrosUnitSummary[];
  createdAt?: string;
  updatedAt?: string;
}

export type UpdateCobrosSettingsDto = Partial<
  Omit<
    CobrosSettings,
    'id' | 'businessId' | 'cobrosMultiUnitEnabled' | 'cobrosUnits' | 'createdAt' | 'updatedAt'
  >
>;

export const getCobrosSettings = async (businessId?: string): Promise<CobrosSettings> => {
  const res = await apiClient.get<CobrosSettings>('/cobros/settings', {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updateCobrosSettings = async (
  dto: UpdateCobrosSettingsDto,
  businessId?: string,
): Promise<CobrosSettings> => {
  const res = await apiClient.patch<CobrosSettings>('/cobros/settings', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const getCobrosUnits = async (options?: {
  businessId?: string;
  includeInactive?: boolean;
}): Promise<CobrosUnitsListResponse> => {
  const params: Record<string, string> = {};
  if (options?.businessId) params.businessId = options.businessId;
  if (options?.includeInactive) params.includeInactive = 'true';
  const res = await apiClient.get<CobrosUnitsListResponse>('/cobros/units', {
    params: Object.keys(params).length > 0 ? params : undefined,
  });
  return res.data;
};

export const createCobrosUnit = async (
  dto: CreateCobrosUnitDto,
  businessId?: string,
): Promise<CobrosUnit> => {
  const res = await apiClient.post<CobrosUnit>('/cobros/units', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updateCobrosUnit = async (
  unitId: string,
  dto: UpdateCobrosUnitDto,
  businessId?: string,
): Promise<CobrosUnit> => {
  const res = await apiClient.patch<CobrosUnit>(`/cobros/units/${unitId}`, dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};
