import { useQuery } from '@tanstack/react-query';
import apiClient from '../lib/apiClient';

export interface AiInvoiceUsageAlerts {
  monthlyThresholdUsd: number;
  businessThresholdUsd: number;
}

export interface AiInvoiceUsageTotals {
  totalScans: number;
  okScans: number;
  errorScans: number;
  totalPages: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  avgDurationMs: number | null;
  errorsByCode: Record<string, number>;
}

export interface AiInvoiceUsageBusinessRow extends AiInvoiceUsageTotals {
  businessId: string;
  businessName: string;
  aiInvoiceScanEnabled: boolean;
  aiInvoiceScanDailyLimit: number;
  overThreshold: boolean;
}

export interface AiInvoiceUsageResponse {
  month: string;
  timezone: string;
  alerts?: AiInvoiceUsageAlerts;
  totals: AiInvoiceUsageTotals;
  businesses: AiInvoiceUsageBusinessRow[];
}

export interface AiInvoiceRecentScanItem {
  id: string;
  createdAt: string;
  businessId: string;
  businessName: string;
  userRole?: string | null;
  model?: string | null;
  status: 'OK' | 'ERROR' | string;
  errorCode: string | null;
  providerStatus?: number | null;
  providerMessage?: string | null;
  durationMs: number | null;
  pages?: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtsTokens?: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  attempts?: number | null;
}

export interface AiInvoiceRecentScansResponse {
  limit: number;
  count: number;
  items: AiInvoiceRecentScanItem[];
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

export function useAiInvoiceRecentScans(params: {
  businessId?: string;
  status?: 'OK' | 'ERROR';
  limit?: number;
  id?: string;
}) {
  const limit = params.limit ?? 50;
  const cleanId = params.id?.trim() || undefined;
  return useQuery<AiInvoiceRecentScansResponse>({
    queryKey: [
      'superadmin',
      'ai-invoice-recent',
      params.businessId || '',
      params.status || 'ALL',
      limit,
      cleanId || '',
    ],
    queryFn: async () => {
      const res = await apiClient.get<AiInvoiceRecentScansResponse>(
        '/superadmin/ai-invoice-scans/recent',
        {
          params: {
            limit,
            ...(params.businessId ? { businessId: params.businessId } : {}),
            ...(params.status ? { status: params.status } : {}),
            ...(cleanId ? { id: cleanId } : {}),
          },
        },
      );
      return res.data;
    },
    staleTime: 10000,
  });
}
