import { useQuery } from '@tanstack/react-query';
import apiClient from '../lib/apiClient';

export interface AiInvoiceUsageTotals {
  totalScans: number;
  okScans: number;
  errorScans: number;
  totalPages: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface AiInvoiceUsageBusinessRow extends AiInvoiceUsageTotals {
  businessId: string;
  businessName: string;
  aiInvoiceScanEnabled: boolean;
  aiInvoiceScanDailyLimit: number;
}

export interface AiInvoiceUsageResponse {
  month: string;
  timezone: string;
  totals: AiInvoiceUsageTotals;
  businesses: AiInvoiceUsageBusinessRow[];
}

export function useAiInvoiceUsage(params: { month?: string; businessId?: string }) {
  return useQuery<AiInvoiceUsageResponse>({
    queryKey: ['superadmin', 'ai-invoice-usage', params.month || '', params.businessId || ''],
    queryFn: async () => {
      const res = await apiClient.get<AiInvoiceUsageResponse>(
        '/superadmin/ai-invoice-scans/usage',
        {
          params: {
            ...(params.month ? { month: params.month } : {}),
            ...(params.businessId ? { businessId: params.businessId } : {}),
          },
        },
      );
      return res.data;
    },
    staleTime: 10000,
  });
}
