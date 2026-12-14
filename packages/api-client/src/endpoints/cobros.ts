import { apiClient } from '../client';

export type CobrosVertical = 'COLEGIO' | 'AGUA' | 'GENERICO';
export type CobrosLateFeeType = 'FIXED' | 'PERCENT';
export type CobrosLateFeeMode = 'ONCE_PER_CHARGE' | 'MONTHLY_ACCUMULATIVE';
export type CobrosLateFeeAppliesTo = 'TUITION_ONLY' | 'TUITION_AND_ENROLLMENT' | 'ALL';
export type CobrosPartialPaymentOrder = 'LATE_FEE_FIRST' | 'PRINCIPAL_FIRST';
export type CobrosChargeSelection = 'OLDEST_FIRST' | 'FREE';
export type CobrosSiblingDiscountType = 'PERCENT' | 'FIXED';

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
  createdAt?: string;
  updatedAt?: string;
}

export type UpdateCobrosSettingsDto = Partial<
  Omit<CobrosSettings, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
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
