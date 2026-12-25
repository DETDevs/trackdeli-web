import { apiClient } from '../client';

export type StockTransferStatus =
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'RECEIVED_WITH_DIFF'
  | 'CANCELLED';

export type TransferDirection = 'incoming' | 'outgoing' | 'all';

export interface TransferDestination {
  id: string;
  name: string;
  posAddress?: string | null;
}

export interface TransferDestinationsResponse {
  organizationId: string | null;
  sharedCatalogEnabled: boolean;
  data: TransferDestination[];
}

export interface TransferPendingCountResponse {
  pendingCount: number;
}

export interface StockTransferItem {
  id: string;
  sharedProductId?: string | null;
  fromProductId: string;
  toProductId?: string | null;
  productNameSnapshot: string;
  unitSnapshot: string;
  presentationId?: string | null;
  presentationFactor: number;
  qtySent: number;
  qtyReceived: number | null;
  qtyDiff: number | null;
  diffReason: string | null;
  unitCost: number | null;
}

export interface StockTransfer {
  id: string;
  organizationId: string;
  transferNumber: string;
  fromBusinessId: string;
  fromBusinessName: string | null;
  toBusinessId: string;
  toBusinessName: string | null;
  status: StockTransferStatus;
  notes: string | null;
  receiveNotes: string | null;
  sentById: string;
  sentByName: string | null;
  sentAt: string;
  receivedById: string | null;
  receivedByName: string | null;
  receivedAt: string | null;
  cancelledById: string | null;
  cancelledByName: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  itemsCount: number;
  items?: StockTransferItem[];
}

export interface StockTransfersListResponse {
  data: StockTransfer[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface GetPosTransfersParams {
  direction?: TransferDirection;
  status?: StockTransferStatus | '';
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  businessId?: string;
}

export interface CreateTransferItemDto {
  productId: string;
  qty: number;
  presentationId?: string;
}

export interface CreateTransferDto {
  toBusinessId: string;
  notes?: string;
  items: CreateTransferItemDto[];
}

export interface MissingDestinationProduct {
  productId: string;
  name: string;
  barcode?: string | null;
  sku?: string | null;
}

export interface ReceiveTransferItemDto {
  itemId: string;
  qtyReceived: number;
  diffReason?: string;
}

export interface ReceiveTransferDto {
  receiveNotes?: string;
  items: ReceiveTransferItemDto[];
}

export interface CancelTransferDto {
  cancelReason: string;
}

export const getPosTransferDestinations = async (
  businessId?: string,
): Promise<TransferDestinationsResponse> => {
  const res = await apiClient.get<TransferDestinationsResponse>(
    '/pos/transfers/destinations',
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const getPosTransferPendingCount = async (
  businessId?: string,
): Promise<TransferPendingCountResponse> => {
  const res = await apiClient.get<TransferPendingCountResponse>(
    '/pos/transfers/pending-count',
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const getPosTransfers = async (
  params?: GetPosTransfersParams,
): Promise<StockTransfersListResponse> => {
  const cleanParams: Record<string, any> = {};
  if (params?.direction) cleanParams.direction = params.direction;
  if (params?.status) cleanParams.status = params.status;
  if (params?.from) cleanParams.from = params.from;
  if (params?.to) cleanParams.to = params.to;
  if (params?.page) cleanParams.page = params.page;
  if (params?.limit) cleanParams.limit = params.limit;
  if (params?.businessId) cleanParams.businessId = params.businessId;

  const res = await apiClient.get<StockTransfersListResponse>('/pos/transfers', {
    params: cleanParams,
  });
  return res.data;
};

export const getPosTransferById = async (
  id: string,
  businessId?: string,
): Promise<StockTransfer> => {
  const res = await apiClient.get<StockTransfer>(`/pos/transfers/${id}`, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const createPosTransfer = async (
  dto: CreateTransferDto,
  businessId?: string,
  headers?: { 'Idempotency-Key'?: string },
): Promise<StockTransfer> => {
  const res = await apiClient.post<StockTransfer>('/pos/transfers', dto, {
    params: businessId ? { businessId } : undefined,
    headers,
  });
  return res.data;
};

export const receivePosTransfer = async (
  id: string,
  dto: ReceiveTransferDto,
  businessId?: string,
): Promise<StockTransfer> => {
  const res = await apiClient.post<StockTransfer>(
    `/pos/transfers/${id}/receive`,
    dto,
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const cancelPosTransfer = async (
  id: string,
  dto: CancelTransferDto,
  businessId?: string,
): Promise<StockTransfer> => {
  const res = await apiClient.post<StockTransfer>(
    `/pos/transfers/${id}/cancel`,
    dto,
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};
