import { apiClient } from '../client';
import type { CreateSalePaymentPayload, SaleResponse } from './pos';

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

// ─── 321a: Clientes de ruta, rutas, Mi ruta de hoy y visitas sin pedido ───

export type PreventaPriceTier = 'RETAIL' | 'WHOLESALE';
export type PreventaPaymentCondition = 'CONTADO' | 'CREDITO';
export type PreventaVisitFrequency = 'WEEKLY' | 'BIWEEKLY';
export type PreventaNoOrderReason =
  | 'CLOSED'
  | 'HAS_STOCK'
  | 'NO_MONEY'
  | 'OWNER_ABSENT'
  | 'OTHER';

export interface PreventaCreditSummary {
  balance: number;
  creditLimit: number | null;
  available: number | null;
  overdueCount: number;
  overdueAmount: number;
}

export interface PreventaRouteSummary {
  id: string;
  name: string;
  sellerId: string;
  visitDays: number[];
  visitFrequency: PreventaVisitFrequency | string;
  biweeklyAnchorDate: string | null;
  isActive: boolean;
}

export interface PreventaCustomer {
  id: string;
  businessId: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  ruc: string | null;
  email: string | null;
  address: string | null;
  lastAddressText: string | null;
  municipality: string | null;
  department: string | null;
  reference: string | null;
  deliveryReference: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  routeId: string | null;
  route: PreventaRouteSummary | null;
  visitOrder: number | null;
  assignedSellerId: string | null;
  effectiveSellerId: string | null;
  effectiveSellerName: string | null;
  priceTier: PreventaPriceTier | string;
  paymentCondition: PreventaPaymentCondition | string;
  creditLimit: number | null;
  creditTermDays: number | null;
  isPendingReview: boolean;
  createdById: string | null;
  isActive: boolean;
  creditSummary: PreventaCreditSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListPreventaCustomersParams {
  routeId?: string;
  sellerId?: string;
  pendingReview?: boolean;
  search?: string;
  page?: number;
  limit?: number;
  businessId?: string;
}

export interface ListPreventaCustomersResponse {
  items: PreventaCustomer[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreatePreventaCustomerDto {
  name: string;
  contactName?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  ruc?: string | null;
  email?: string | null;
  address?: string | null;
  municipality?: string | null;
  department?: string | null;
  reference?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  routeId?: string | null;
  visitOrder?: number | null;
  assignedSellerId?: string | null;
  priceTier?: PreventaPriceTier;
  paymentCondition?: PreventaPaymentCondition;
  creditLimit?: number | null;
  creditTermDays?: number | null;
  isActive?: boolean;
}

export interface UpdatePreventaCustomerDto {
  name?: string;
  contactName?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  ruc?: string | null;
  email?: string | null;
  address?: string | null;
  municipality?: string | null;
  department?: string | null;
  reference?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  routeId?: string | null;
  visitOrder?: number | null;
  assignedSellerId?: string | null;
  priceTier?: PreventaPriceTier;
  paymentCondition?: PreventaPaymentCondition;
  creditLimit?: number | null;
  creditTermDays?: number | null;
  isActive?: boolean;
}

export interface ApprovePreventaCustomerDto {
  routeId?: string | null;
  visitOrder?: number | null;
  assignedSellerId?: string | null;
  priceTier?: PreventaPriceTier;
  paymentCondition?: PreventaPaymentCondition;
  creditLimit?: number | null;
  creditTermDays?: number | null;
}

export interface PreventaRoute {
  id: string;
  businessId: string;
  name: string;
  sellerId: string;
  sellerName: string | null;
  visitDays: number[];
  visitFrequency: PreventaVisitFrequency | string;
  biweeklyAnchorDate: string | null;
  isActive: boolean;
  notes: string | null;
  customersCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListPreventaRoutesResponse {
  routes: PreventaRoute[];
}

export interface CreatePreventaRouteDto {
  name: string;
  sellerId: string;
  visitDays: number[];
  visitFrequency?: PreventaVisitFrequency;
  biweeklyAnchorDate?: string | null;
  notes?: string | null;
}

export interface UpdatePreventaRouteDto {
  name?: string;
  sellerId?: string;
  visitDays?: number[];
  visitFrequency?: PreventaVisitFrequency;
  biweeklyAnchorDate?: string | null;
  notes?: string | null;
}

export interface SetRouteCustomersResponse {
  routeId: string;
  routeName: string;
  customersCount: number;
  customers: Array<{
    id: string;
    name: string;
    contactName: string | null;
    phone: string | null;
    visitOrder: number | null;
    isActive: boolean;
  }>;
}

export interface ReassignRouteSellerDto {
  fromSellerId: string;
  toSellerId: string;
}

export interface ReassignRouteSellerResponse {
  fromSellerId: string;
  toSellerId: string;
  routesMoved: number;
  customersMoved: number;
}

export interface PreventaVisitSummary {
  id: string;
  outcome: 'WITH_ORDER' | 'ORDER' | 'NO_ORDER' | string;
  preorderId?: string | null;
  noOrderReason: PreventaNoOrderReason | string | null;
  noOrderNotes: string | null;
  visitedAt: string;
  latitude: number | null;
  longitude: number | null;
}

export interface MyRouteCustomer {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  municipality: string | null;
  department: string | null;
  reference: string | null;
  latitude: number | null;
  longitude: number | null;
  visitOrder: number | null;
  priceTier: PreventaPriceTier | string;
  paymentCondition: PreventaPaymentCondition | string;
  isPendingReview: boolean;
  creditSummary: PreventaCreditSummary | null;
  status: 'PENDING' | 'NO_ORDER' | 'ORDER' | string;
  visit: PreventaVisitSummary | null;
}

export interface MyRouteItem {
  id: string;
  name: string;
  visitDays: number[];
  visitFrequency: PreventaVisitFrequency | string;
  biweeklyAnchorDate: string | null;
  customers: MyRouteCustomer[];
}

export interface MyRouteResponse {
  date: string;
  timeZone: string;
  dayOfWeek: number;
  sellerId: string;
  summary: {
    total: number;
    visited: number;
    pending: number;
  };
  routes: MyRouteItem[];
}

export interface CreateNoOrderVisitDto {
  customerId: string;
  noOrderReason: PreventaNoOrderReason;
  noOrderNotes?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  visitDate?: string;
  clientRequestId: string;
}

export interface NoOrderVisitResponse {
  id: string;
  businessId: string;
  routeId: string | null;
  customerId: string;
  sellerId: string;
  visitDate: string;
  outcome: string;
  noOrderReason: PreventaNoOrderReason | string | null;
  noOrderNotes: string | null;
  latitude: number | null;
  longitude: number | null;
  visitedAt: string;
  clientRequestId: string;
  idempotentReplay: boolean;
}

export const getPreventaCustomers = async (
  params?: ListPreventaCustomersParams,
): Promise<ListPreventaCustomersResponse> => {
  const query: Record<string, any> = {};
  if (params?.routeId) query.routeId = params.routeId;
  if (params?.sellerId) query.sellerId = params.sellerId;
  if (params?.pendingReview !== undefined) {
    query.pendingReview = String(params.pendingReview);
  }
  if (params?.search) query.search = params.search;
  if (params?.page) query.page = params.page;
  if (params?.limit) query.limit = params.limit;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<ListPreventaCustomersResponse>('/pos/preventa/customers', {
    params: query,
  });
  return res.data;
};

export const getPreventaCustomerById = async (
  id: string,
  businessId?: string,
): Promise<PreventaCustomer> => {
  const res = await apiClient.get<PreventaCustomer>(`/pos/preventa/customers/${id}`, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const createPreventaCustomer = async (
  dto: CreatePreventaCustomerDto,
  businessId?: string,
): Promise<PreventaCustomer> => {
  const res = await apiClient.post<PreventaCustomer>('/pos/preventa/customers', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updatePreventaCustomer = async (
  id: string,
  dto: UpdatePreventaCustomerDto,
  businessId?: string,
): Promise<PreventaCustomer> => {
  const res = await apiClient.patch<PreventaCustomer>(`/pos/preventa/customers/${id}`, dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const approvePreventaCustomer = async (
  id: string,
  dto: ApprovePreventaCustomerDto,
  businessId?: string,
): Promise<PreventaCustomer> => {
  const res = await apiClient.post<PreventaCustomer>(
    `/pos/preventa/customers/${id}/approve`,
    dto,
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const getPreventaRoutes = async (
  params?: { sellerId?: string; includeInactive?: boolean; businessId?: string },
): Promise<ListPreventaRoutesResponse> => {
  const query: Record<string, any> = {};
  if (params?.sellerId) query.sellerId = params.sellerId;
  if (params?.includeInactive) query.includeInactive = 'true';
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<ListPreventaRoutesResponse>('/pos/preventa/routes', {
    params: query,
  });
  return res.data;
};

export const createPreventaRoute = async (
  dto: CreatePreventaRouteDto,
  businessId?: string,
): Promise<PreventaRoute> => {
  const res = await apiClient.post<PreventaRoute>('/pos/preventa/routes', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updatePreventaRoute = async (
  id: string,
  dto: UpdatePreventaRouteDto,
  businessId?: string,
): Promise<PreventaRoute> => {
  const res = await apiClient.patch<PreventaRoute>(`/pos/preventa/routes/${id}`, dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const deactivatePreventaRoute = async (
  id: string,
  businessId?: string,
): Promise<PreventaRoute> => {
  const res = await apiClient.post<PreventaRoute>(
    `/pos/preventa/routes/${id}/deactivate`,
    {},
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const setPreventaRouteCustomers = async (
  routeId: string,
  customerIds: string[],
  businessId?: string,
): Promise<SetRouteCustomersResponse> => {
  const res = await apiClient.put<SetRouteCustomersResponse>(
    `/pos/preventa/routes/${routeId}/customers`,
    { customerIds },
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const reassignPreventaRouteSeller = async (
  dto: ReassignRouteSellerDto,
  businessId?: string,
): Promise<ReassignRouteSellerResponse> => {
  const res = await apiClient.post<ReassignRouteSellerResponse>(
    '/pos/preventa/routes/reassign-seller',
    dto,
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const getMyPreventaRoute = async (
  params?: { date?: string; sellerId?: string; businessId?: string },
): Promise<MyRouteResponse> => {
  const query: Record<string, any> = {};
  if (params?.date) query.date = params.date;
  if (params?.sellerId) query.sellerId = params.sellerId;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<MyRouteResponse>('/pos/preventa/my-route', {
    params: query,
  });
  return res.data;
};

export const createPreventaNoOrderVisit = async (
  dto: CreateNoOrderVisitDto,
  businessId?: string,
): Promise<NoOrderVisitResponse> => {
  const res = await apiClient.post<NoOrderVisitResponse>('/pos/preventa/visits/no-order', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

// ─── 322a: Catálogo del vendedor, pedidos de preventa y enlace PDF ───

export interface PreventaCatalogPresentation {
  id: string;
  name: string;
  unitsPerPresentation: number;
  factor: number;
  price: number;
  wholesalePrice: number | null;
  effectivePrice: number;
  barcode: string | null;
}

export interface PreventaCatalogProduct {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  barcode: string | null;
  sku: string | null;
  imageUrl: string | null;
  trackStock: boolean;
  available: number | null;
  unit: string;
  price: number;
  wholesalePrice: number | null;
  effectivePrice: number;
  priceTierApplied: PreventaPriceTier | string;
  presentations: PreventaCatalogPresentation[];
  updatedAt: string;
}

export interface PreventaCatalogResponse {
  priceTier: PreventaPriceTier | string;
  items: PreventaCatalogProduct[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PreventaAllCatalogResponse {
  serverNow: string;
  priceTier: PreventaPriceTier | string;
  total: number;
  items: PreventaCatalogProduct[];
}

export type PreorderStatus =
  | 'RAISED'
  | 'PREPARING'
  | 'READY'
  | 'DELIVERED'
  | 'PARTIALLY_DELIVERED'
  | 'NOT_DELIVERED'
  | 'CANCELLED'
  | string;

export interface PreorderCreditWarning {
  code: string;
  message: string;
  overdueCount?: number;
  overdueAmount?: number;
  balance?: number;
  creditLimit?: number;
  projectedBalance?: number;
}

export interface PreorderInsufficientStockItem {
  productId: string;
  name: string;
  requested: number;
  available: number;
}

export interface PreorderItem {
  id: string;
  productId: string;
  presentationId: string | null;
  productName: string;
  unitName: string;
  unitsPerPresentation: number;
  orderedQty: number;
  preparedQty: number;
  deliveredQty: number | null;
  bonusQty: number;
  reservedBaseQty: number;
  unitPrice: number;
  priceTierApplied: PreventaPriceTier | string;
  discountAmount: number;
  lineTotal: number;
  shortageReason: string | null;
}

export interface PreorderEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  note: string | null;
  metadata: any;
  createdAt: string;
}

export interface PreorderCustomerSnapshot {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  ruc?: string | null;
  address: string | null;
  reference: string | null;
}

export interface PreventaOrder {
  id: string;
  businessId: string;
  orderNumber: string;
  clientRequestId: string | null;
  customerId: string;
  customer?: PreorderCustomerSnapshot;
  routeId: string | null;
  routeName: string | null;
  sellerId: string;
  sellerName: string;
  status: PreorderStatus;
  paymentCondition: PreventaPaymentCondition | string;
  creditTermDays: number | null;
  deliveryDate: string;
  notes: string | null;
  subtotal: number;
  total: number;
  deliveredTotal: number | null;
  saleId: string | null;
  notDeliveredReason: string | null;
  cancelReason: string | null;
  creditWarningSnapshot: PreorderCreditWarning[] | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  updatedAt: string;
  items: PreorderItem[];
  events?: PreorderEvent[];
  warnings?: PreorderCreditWarning[];
  idempotentReplay?: boolean;
}

export interface PreorderItemInput {
  id?: string;
  productId: string;
  presentationId?: string | null;
  quantity: number;
  unitPrice?: number | null;
}

export interface CreatePreorderDto {
  clientRequestId?: string;
  customerId: string;
  items: PreorderItemInput[];
  paymentCondition?: PreventaPaymentCondition;
  deliveryDate?: string;
  notes?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface UpdatePreorderDto {
  items?: PreorderItemInput[];
  paymentCondition?: PreventaPaymentCondition;
  deliveryDate?: string;
  notes?: string | null;
}

export interface ListPreordersParams {
  status?: string;
  deliveryDate?: string;
  customerId?: string;
  sellerId?: string;
  overdue?: boolean;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
  businessId?: string;
}

export interface ListPreordersResponse {
  items: PreventaOrder[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SharePreorderLinkResponse {
  token: string;
  url: string;
  expiresAt: string;
  documentKind: 'PREORDER';
  orderNumber: string;
  legend: string;
  shareText: string;
}

export const getPreventaCatalog = async (params?: {
  customerId?: string;
  search?: string;
  categoryId?: string;
  page?: number;
  limit?: number;
  businessId?: string;
}): Promise<PreventaCatalogResponse> => {
  const query: Record<string, any> = {};
  if (params?.customerId) query.customerId = params.customerId;
  if (params?.search) query.search = params.search;
  if (params?.categoryId) query.categoryId = params.categoryId;
  if (params?.page) query.page = params.page;
  if (params?.limit) query.limit = params.limit;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<PreventaCatalogResponse>('/pos/preventa/catalog', {
    params: query,
  });
  return res.data;
};

export const getPreventaAllCatalog = async (params?: {
  customerId?: string;
  updatedSince?: string;
  businessId?: string;
}): Promise<PreventaAllCatalogResponse> => {
  const query: Record<string, any> = {};
  if (params?.customerId) query.customerId = params.customerId;
  if (params?.updatedSince) query.updatedSince = params.updatedSince;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<PreventaAllCatalogResponse>('/pos/preventa/catalog/all', {
    params: query,
  });
  return res.data;
};

export const getPreventaOrders = async (
  params?: ListPreordersParams,
): Promise<ListPreordersResponse> => {
  const query: Record<string, any> = {};
  if (params?.status) query.status = params.status;
  if (params?.deliveryDate) query.deliveryDate = params.deliveryDate;
  if (params?.customerId) query.customerId = params.customerId;
  if (params?.sellerId) query.sellerId = params.sellerId;
  if (params?.overdue !== undefined) query.overdue = params.overdue ? 'true' : 'false';
  if (params?.from) query.from = params.from;
  if (params?.to) query.to = params.to;
  if (params?.page) query.page = params.page;
  if (params?.limit) query.limit = params.limit;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<ListPreordersResponse>('/pos/preventa/orders', {
    params: query,
  });
  return res.data;
};

export const getPreventaOrderById = async (
  id: string,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.get<PreventaOrder>(`/pos/preventa/orders/${id}`, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const createPreventaOrder = async (
  dto: CreatePreorderDto,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.post<PreventaOrder>('/pos/preventa/orders', dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const updatePreventaOrder = async (
  id: string,
  dto: UpdatePreorderDto,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.patch<PreventaOrder>(`/pos/preventa/orders/${id}`, dto, {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const cancelPreventaOrder = async (
  id: string,
  reason?: string,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.post<PreventaOrder>(
    `/pos/preventa/orders/${id}/cancel`,
    reason ? { reason } : {},
    {
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

export const uploadPreventaOrderSharePdf = async (
  orderId: string,
  pdfBlob: Blob,
  fileName: string = 'pedido.pdf',
  businessId?: string,
): Promise<SharePreorderLinkResponse> => {
  const formData = new FormData();
  formData.append('file', pdfBlob, fileName);

  const res = await apiClient.post<SharePreorderLinkResponse>(
    `/pos/preventa/orders/${orderId}/share-link`,
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      params: businessId ? { businessId } : undefined,
    },
  );
  return res.data;
};

// ─── 323a: Bodega, lista de carga, faltantes, entregas y stock ligero ───

export interface PreventaCatalogStockItem {
  id: string;
  available: number | null;
}

export interface PreventaCatalogStockResponse {
  serverNow: string;
  total: number;
  items: PreventaCatalogStockItem[];
}

export interface PreventaLoadingListBreakdownItem {
  presentationId: string | null;
  unitName: string;
  unitsPerPresentation: number;
  qty: number;
}

export interface PreventaLoadingListProduct {
  productId: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  baseUnit: string;
  totalBaseQty: number;
  breakdown: PreventaLoadingListBreakdownItem[];
  breakdownLabel: string;
  orders: Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    qty: number;
    unitName: string;
  }>;
}

export interface PreventaLoadingListResponse {
  filters: {
    deliveryDate: string;
    routeId: string | null;
    statuses: string[];
  };
  summary: {
    ordersCount: number;
    customersCount: number;
    productsCount: number;
    totalAmount: number;
  };
  products: PreventaLoadingListProduct[];
}

export interface BatchPreordersResponse {
  updatedCount: number;
  updatedIds: string[];
  orders: PreventaOrder[];
  ignored: Array<{
    id: string;
    orderNumber?: string;
    status?: string;
    reason: string;
  }>;
}

export interface PreventaPickSheetItem {
  id: string;
  productId: string;
  presentationId: string | null;
  productName: string;
  barcode: string | null;
  sku: string | null;
  unitName: string;
  unitsPerPresentation: number;
  orderedQty: number;
  preparedQty: number;
  deliveredQty: number | null;
  unitPrice: number;
  priceTierApplied: PreventaPriceTier | string;
  lineTotal: number;
  shortageReason: string | null;
}

export interface PreventaPickSheet {
  id: string;
  orderNumber: string;
  status: PreorderStatus;
  deliveryDate: string;
  paymentCondition: PreventaPaymentCondition | string;
  creditTermDays: number | null;
  notes: string | null;
  subtotal: number;
  total: number;
  deliveredTotal: number | null;
  createdAt: string;
  customer: {
    id: string;
    name: string;
    contactName: string | null;
    ruc: string | null;
    address: string | null;
    reference: string | null;
    phone: string | null;
    whatsapp: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  seller: {
    id: string;
    name: string;
  };
  route: {
    id: string;
    name: string;
  } | null;
  items: PreventaPickSheetItem[];
  previousBalance: number | null;
  customerCredit: PreventaCreditSummary | null;
}

export interface ReportShortageItemDto {
  itemId: string;
  preparedQty: number;
  reason?: string;
}

export interface ReportShortageDto {
  items: ReportShortageItemDto[];
}

export interface DeliverPreorderItemDto {
  itemId: string;
  deliveredQty: number;
}

export interface DeliverPreorderDto {
  clientRequestId?: string;
  items?: DeliverPreorderItemDto[];
  paymentCondition?: PreventaPaymentCondition;
  cashRegisterId?: string;
  paymentMethod?: 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'CREDITO';
  amountPaid?: number;
  reference?: string;
  bankId?: string;
  bankName?: string;
  currency?: string;
  exchangeRate?: number;
  payments?: CreateSalePaymentPayload[];
  approvalToken?: string;
  notes?: string;
}

export interface DeliverPreorderResponse {
  order: PreventaOrder;
  sale: SaleResponse;
  idempotentReplay?: boolean;
}

export type PreventaNotDeliveredReason = 'CLOSED' | 'REJECTED' | 'NO_MONEY' | 'OTHER';

export interface NotDeliveredPreorderDto {
  reason: PreventaNotDeliveredReason;
  notes?: string;
}

export const getPreventaCatalogStock = async (
  businessId?: string,
): Promise<PreventaCatalogStockResponse> => {
  const res = await apiClient.get<PreventaCatalogStockResponse>('/pos/preventa/catalog/stock', {
    params: businessId ? { businessId } : undefined,
  });
  return res.data;
};

export const getPreventaLoadingList = async (params?: {
  deliveryDate?: string;
  routeId?: string;
  statuses?: string;
  businessId?: string;
}): Promise<PreventaLoadingListResponse> => {
  const query: Record<string, any> = {};
  if (params?.deliveryDate) query.deliveryDate = params.deliveryDate;
  if (params?.routeId) query.routeId = params.routeId;
  if (params?.statuses) query.statuses = params.statuses;
  if (params?.businessId) query.businessId = params.businessId;

  const res = await apiClient.get<PreventaLoadingListResponse>(
    '/pos/preventa/warehouse/loading-list',
    { params: query },
  );
  return res.data;
};

export const preparePreventaOrders = async (
  orderIds: string[],
  businessId?: string,
): Promise<BatchPreordersResponse> => {
  const res = await apiClient.post<BatchPreordersResponse>(
    '/pos/preventa/orders/prepare',
    { orderIds },
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};

export const markPreventaOrdersReady = async (
  orderIds: string[],
  businessId?: string,
): Promise<BatchPreordersResponse> => {
  const res = await apiClient.post<BatchPreordersResponse>(
    '/pos/preventa/orders/ready',
    { orderIds },
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};

export const getPreventaPickSheet = async (
  orderId: string,
  businessId?: string,
): Promise<PreventaPickSheet> => {
  const res = await apiClient.get<PreventaPickSheet>(
    `/pos/preventa/orders/${orderId}/pick-sheet`,
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};

export const reportPreventaOrderShortage = async (
  orderId: string,
  dto: ReportShortageDto,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.post<PreventaOrder>(
    `/pos/preventa/orders/${orderId}/shortage`,
    dto,
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};

export const deliverPreventaOrder = async (
  orderId: string,
  dto: DeliverPreorderDto,
  businessId?: string,
): Promise<DeliverPreorderResponse> => {
  const res = await apiClient.post<DeliverPreorderResponse>(
    `/pos/preventa/orders/${orderId}/deliver`,
    dto,
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};

export const markPreventaOrderNotDelivered = async (
  orderId: string,
  dto: NotDeliveredPreorderDto,
  businessId?: string,
): Promise<PreventaOrder> => {
  const res = await apiClient.post<PreventaOrder>(
    `/pos/preventa/orders/${orderId}/not-delivered`,
    dto,
    { params: businessId ? { businessId } : undefined },
  );
  return res.data;
};
