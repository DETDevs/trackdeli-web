import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../lib/apiClient';
import toast from 'react-hot-toast';

export type BusinessType = 'NEGOCIO' | 'EMPRESA_RIDERS';
export type BusinessAccountType = 'CLIENTE' | 'DEMO' | 'INTERNO';

export interface BusinessContact {
  name: string | null;
  role: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  municipality: string | null;
  department: string | null;
  taxId: string | null;
  notes: string | null;
}

export interface UnifiedPaymentProductItem {
  id: string;
  subscriptionId: string;
  productType: string;
  name: string;
  amountAttributed: number | null;
}

export interface UnifiedPaymentItem {
  id: string;
  source: 'MEMBERSHIP' | 'COMMERCIAL';
  paidAt: string;
  paidAtIso: string;
  type: 'MEMBRESIA' | 'MANTENIMIENTO' | 'PRIMA' | 'CUOTA' | 'PAGO_UNICO';
  concept: string;
  productType?: string | null;
  billingScope?: 'MEMBERSHIP' | 'PRODUCT' | 'COMMERCIAL';
  period: { start: string; end: string } | null;
  overlapsWith?: string[];
  products: UnifiedPaymentProductItem[];
  paymentMethod: string;
  referenceNumber: string | null;
  amount: number;
  currency: string;
  paymentProofUrl: string | null;
  status: 'VIGENTE' | 'FINALIZADA' | 'ANULADO' | string;
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  actions: {
    membershipId: string | null;
    commercialPaymentId: string | null;
    agreementId: string | null;
    canEdit: boolean;
    canVoid: boolean;
    canAttachProof: boolean;
  };
}

export interface UnifiedPaymentsResponse {
  businessId: string;
  businessName: string;
  accountType: BusinessAccountType;
  totalCount: number;
  totalsByCurrency: Record<string, number>;
  payments: UnifiedPaymentItem[];
}

export interface AccountPaymentSummaryGroup {
  label: string;
  productType: string | null;
  billingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
  totalPaidUsd: number;
  totalPaidNio: number;
  validPaymentsCount: number;
  overlappingPaymentsCount: number;
  lastPayment: {
    id: string;
    paidAt: string;
    amount: number;
    currency: string;
    period: { start: string; end: string };
  } | null;
}

export interface BusinessAccountPaymentSummary {
  membership: AccountPaymentSummaryGroup;
  products: AccountPaymentSummaryGroup[];
  totalPaidByCurrency: Record<string, number>;
}

export interface UpcomingChargeItem {
  scope: 'MEMBERSHIP' | 'PRODUCT';
  productType: 'DELIVERY' | 'POS' | 'CARTERA_COBRO' | 'CITAS' | 'PREVENTA' | 'COBROS' | null;
  label: string;
  amount: number;
  currency: 'USD' | 'NIO';
  dueDate: string;
  daysUntilDue: number | null;
  billingAnchorDay: number | null;
  status: string;
}

export interface BusinessItem {
  id: string;
  name: string;
  accountType?: BusinessAccountType;
  contact?: BusinessContact;
  suggestedContact?: Partial<BusinessContact>;
  contactName?: string | null;
  contactRole?: string | null;
  contactPhone?: string | null;
  contactWhatsapp?: string | null;
  contactEmail?: string | null;
  contactAddress?: string | null;
  contactMunicipality?: string | null;
  contactDepartment?: string | null;
  contactTaxId?: string | null;
  contactNotes?: string | null;
  type: string | null;
  businessType?: BusinessType;
  commissionRate?: number;
  altCommissionRate?: number;
  altCommissionDistanceKm?: number;
  dispatchTimeoutMin?: number;
  logoUrl: string | null;
  latitude: number | null;
  longitude: number | null;
  isActive: boolean;
  createdAt: string;
  _count: {
    orders: number;
    users: number;
  };
  ordersToday: number;
  ordersThisMonth: number;
  activeOrders: number;
  whatsappNumber?: string | null;
  whatsappDisplay?: string | null;
  billing_anchor_day?: number | null;
  current_period_start?: string | null;
  due_date?: string | null;
  grace_ends_at?: string | null;
  membership_status?: 'VIGENTE' | 'POR_VENCER' | 'EN_GRACIA' | 'VENCIDO' | 'ACTIVE' | 'EXPIRED' | 'NONE' | 'NOT_CONTRACTED' | string;
  days_until_due?: number | null;
  lastActivity?: string | null;
  lastLoginAt?: string | null;
  membership?: {
    status: 'VIGENTE' | 'POR_VENCER' | 'EN_GRACIA' | 'VENCIDO' | 'ACTIVE' | 'EXPIRED' | 'NONE' | 'NOT_CONTRACTED' | string;
    billing_anchor_day?: number | null;
    current_period_start?: string | null;
    due_date?: string | null;
    grace_ends_at?: string | null;
    days_until_due?: number | null;
    endDate: string | null;
    daysLeft: number | null;
  };
  productSubscriptions?: Array<{
    id?: string;
    productType: 'DELIVERY' | 'POS' | 'CARTERA_COBRO' | 'CITAS' | 'PREVENTA' | 'COBROS';
    status: 'ACTIVE' | 'INACTIVE';
    deliveryMonthlyFee?: number | null;
    posVertical?: 'RESTAURANTE' | 'RETAIL' | null;
    salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
    maxDevices?: number | null;
    webAdminEnabled?: boolean;
    webBillingEnabled?: boolean;
    maxWebDevices?: number | null;
    maxMobileDevices?: number | null;
    webBillingMonthlyUsd?: number | null;
    trialHours?: number | null;
    trialStartedAt?: string | null;
    trialEndsAt?: string | null;
    posMonthlyFee?: number | null;
    carteraMonthlyFee?: number | null;
    citasMonthlyFee?: number | null;
    preventaMonthlyFee?: number | null;
    cobrosVertical?: 'COLEGIO' | 'AGUA' | 'GENERICO' | null;
    cobrosMonthlyFee?: number | null;
    offlineLoginEnabled?: boolean;
    maxOfflineDays?: number | null;
    maxRouteSellers?: number | null;
    routeSellersUsed?: number;
    billingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
    monthlyFee?: number;
    ownBillingAnchorDay?: number | null;
    ownPeriodStart?: string | null;
    ownPeriodEnd?: string | null;
    billing?: {
      billingMode: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
      billingAnchorDay: number | null;
      periodStart: string | null;
      periodEnd: string | null;
      dueDate: string | null;
      graceEndsAt: string | null;
      status: string;
      daysUntilDue: number | null;
      isActive: boolean;
      isInGrace: boolean;
      nextChargeDate: string | null;
      nextChargeAmount: number | null;
    };
  }>;
  industry?: {
    id: string;
    name: string;
  };
  organizationId?: string | null;
  hasPOS?: boolean;
  hasTrackDeli?: boolean;
  hasCarteraCobro?: boolean;
  hasCitas?: boolean;
  hasPreventa?: boolean;
  preventaMonthlyFee?: number | null;
  maxRouteSellers?: number | null;
  routeSellersUsed?: number;
  salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
  maxDevices?: number | null;
  webAdminEnabled?: boolean;
  webBillingEnabled?: boolean;
  maxWebDevices?: number | null;
  webBillingMonthlyUsd?: number | null;
  trialHours?: number | null;
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  posVertical?: string | null;
  activeDevices?: number;
  monthly_amount?: number;
  // 244b / 328a: cobertura comercial y cobros próximos
  monthly_amount_nio?: number;
  membership_monthly_amount?: number;
  own_period_monthly_amount?: number;
  upcomingCharges?: UpcomingChargeItem[];
  coverage_source?: 'MAINTENANCE_FREE' | 'MEMBERSHIP' | null;
  maintenance_free_ends_at?: string | null;
  commercial_overdue?: boolean;
  has_product_trial?: boolean;
  is_trial?: boolean;
  products?: Array<{
    id: string;
    type: string;
    status: string;
    name: string;
    fee: number;
  }>;
  devices?: {
    active: number;
    allowed: number | null;
  };
  users?: {
    active: number;
    limit: number;
  };
  last_seen_at?: string | null;
  last_sale_at?: string | null;
  lastActivityAt?: string | null;
  desktopVersion?: string | null;
  tracksBatches?: boolean;
  useListPrice?: boolean;
  twoStepSaleEnabled?: boolean;
  twoStepTicketTtlHours?: number;
  twoStepMinVersion?: string | null;
  deliveryChannelEnabled?: boolean;
  pedidosYaChannelEnabled?: boolean;
  distributorFeaturesEnabled?: boolean;
  warrantiesEnabled?: boolean;
  warrantyReplacementPolicy?: 'CONTINUE_ORIGINAL' | 'RESTART';
  aiInvoiceScanEnabled?: boolean;
  aiInvoiceScanDailyLimit?: number;
  cobrosMultiUnitEnabled?: boolean;
  userPermissionsEnabled?: boolean;
  maxMobileDevices?: number | null;
  activeMobileDevices?: number;
  mobileDevices?: {
    active: number;
    allowed: number | null;
  };
}

export interface BusinessDetail extends BusinessItem {
  defaultGeofenceRadiusM: number;
  encargados: Array<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    isActive: boolean;
    createdAt: string;
  }>;
  riders: Array<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    vehicleType: string | null;
    vehiclePlate: string | null;
    profilePhotoUrl: string | null;
  }>;
  recentOrders: Array<{
    id: string;
    status: string;
    customerName: string;
    customerPhone: string;
    destinationAddress: string | null;
    deliveryFee: number;
    createdAt: string;
    takenAt: string | null;
    deliveredAt: string | null;
    deliveryUser?: {
      id: string;
      name: string;
      phone: string | null;
      vehicleType: string | null;
    } | null;
  }>;
  monthlyMetrics: {
    ordersCreated: number;
    ordersDelivered: number;
    ordersCancelled: number;
    deliveryRate: number;
  };
  userUsage?: {
    used: number;
    base: number;
    extra: number;
    limit: number;
    remaining: number;
  };
  posPhone?: string | null;
  posAddress?: string | null;
  posFooter?: string | null;
  taxId?: string | null;
  phone?: string | null;
  address?: string | null;
  accountSummary?: BusinessAccountPaymentSummary;
  overlappingPayments?: Array<{
    paymentId: string;
    scope: 'MEMBERSHIP' | 'PRODUCT';
    productType: string | null;
    label: string;
    amount: number;
    currency: string;
    period: { start: string; end: string };
    overlapsWith: string[];
  }>;
}

export interface CreateBusinessInput {
  name: string;
  type?: string;
  businessType?: BusinessType;
  commissionRate?: number;
  altCommissionRate?: number;
  altCommissionDistanceKm?: number;
  dispatchTimeoutMin?: number;
  industryId?: string;
  organizationId?: string;
  branchMode?: 'SINGLE' | 'NEW_GROUP' | 'EXISTING_GROUP';
  groupName?: string;
  sourceBusinessId?: string;
  productsMode?: 'SHARED' | 'COPY_ONCE' | 'EMPTY';
  enableSharedCatalog?: boolean;
  managerMode?: 'NEW' | 'EXISTING';
  managerUserId?: string;
  ownerUserId?: string;
  hasDelivery?: boolean;
  deliveryMonthlyFee?: number;
  hasPOS?: boolean;
  posVertical?: string;
  salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
  maxDevices?: number | null;
  trialHours?: number | null;
  posMonthlyFee?: number;
  webAdminEnabled?: boolean;
  webBillingEnabled?: boolean;
  maxWebDevices?: number | null;
  webBillingMonthlyUsd?: number | null;
  hasCarteraCobro?: boolean;
  carteraMonthlyFee?: number;
  hasCitas?: boolean;
  citasMonthlyFee?: number;
  citasBillingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
  citasTrialDays?: number;
  hasPreventa?: boolean;
  preventaMonthlyFee?: number;
  maxRouteSellers?: number;
  preventaBillingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
  preventaTrialDays?: number;
  hasCobros?: boolean;
  cobrosVertical?: 'COLEGIO' | 'AGUA' | 'GENERICO';
  cobrosMonthlyFee?: number;
  cobrosOfflineLoginEnabled?: boolean;
  cobrosMaxOfflineDays?: number;
  carteraBillingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
  carteraTrialDays?: number;
  deliveryBillingMode?: 'WITH_MEMBERSHIP' | 'OWN_PERIOD';
  deliveryTrialDays?: number;
  tracksBatches?: boolean;
  useListPrice?: boolean;
  twoStepSaleEnabled?: boolean;
  twoStepTicketTtlHours?: number;
  deliveryChannelEnabled?: boolean;
  pedidosYaChannelEnabled?: boolean;
  encargado?: {
    name: string;
    email: string;
    password: string;
  };
  maxMobileDevices?: number | null;
  saleModality?: string;
  commercial?: any;
  startType?: 'TRIAL' | 'PAID';
  trialDays?: number;
  firstPayment?: {
    amount?: number;
    paymentMethod?: string;
    paidAt?: string;
    notes?: string;
    paymentProofUrl?: string;
  };
}

export interface CreateBusinessResult {
  business: {
    id: string;
    name: string;
    type: string | null;
    businessType?: BusinessType;
    isActive: boolean;
    createdAt: string;
  };
  encargado: {
    id: string;
    name: string;
    email: string;
    temporaryPassword: string;
    role: string;
    isActive: boolean;
  };
  membership?: any;
}

export interface BusinessCounters {
  all: number;
  clientes?: number;
  demos?: number;
  internos?: number;
  activo: number;
  por_vencer: number;
  en_gracia: number;
  vencido: number;
  prueba: number;
  productos_en_prueba?: number;
  inactivo: number;
}

export interface BusinessesResponse {
  data: BusinessItem[];
  counters: BusinessCounters;
}

export interface BusinessesQueryParams {
  status?: string;
  accountType?: string;
  hasProductTrial?: string;
  search?: string;
  type?: string;
  sortBy?: string;
  order?: 'asc' | 'desc';
  format?: 'object' | 'array';
}

export function useBusinesses(params?: BusinessesQueryParams) {
  return useQuery<BusinessItem[]>({
    queryKey: ['superadmin-businesses', params],
    queryFn: async () => {
      const { data } = await apiClient.get('/superadmin/businesses', {
        params: { ...params, format: 'array' },
      });
      return Array.isArray(data) ? data : (data.data || []);
    },
    refetchInterval: 30000,
  });
}

export function useBusinessesEnriched(params?: BusinessesQueryParams) {
  return useQuery<BusinessesResponse>({
    queryKey: ['superadmin-businesses', 'enriched', params],
    queryFn: async () => {
      const { data } = await apiClient.get('/superadmin/businesses', {
        params: { ...params, format: 'object' },
      });
      if (Array.isArray(data)) {
        const all = data;
        return {
          data: all,
          counters: {
            all: all.length,
            activo: all.filter((b) => b.isActive).length,
            por_vencer: all.filter((b) => b.isActive && b.membership_status === 'POR_VENCER').length,
            en_gracia: all.filter((b) => b.isActive && b.membership_status === 'EN_GRACIA').length,
            vencido: all.filter((b) => b.isActive && b.membership_status === 'VENCIDO').length,
            prueba: all.filter((b) => b.isActive && b.is_trial).length,
            inactivo: all.filter((b) => !b.isActive).length,
          },
        };
      }
      return data;
    },
    refetchInterval: 30000,
  });
}

export interface BusinessesHealthSummary {
  total: number;
  activeNow: number;
  activeToday: number;
  inactive: number;
  neverUsed: number;
  withIssues: number;
}

export interface BusinessHealthItem {
  businessId: string;
  businessName: string;
  accountType: BusinessAccountType;
  status: 'ACTIVE_NOW' | 'ACTIVE_TODAY' | 'INACTIVE' | 'NEVER_USED';
  daysInactive: number | null;
  lastActivityAt: string | null;
  lastSaleAt: string | null;
  desktopVersion: string | null;
  hasOpenShift: boolean;
  offlineIssuesCount: number;
  aiErrors24h: number;
}

export interface BusinessesHealthResponse {
  generatedAt: string;
  timezone: string;
  summary: BusinessesHealthSummary;
  businesses: BusinessHealthItem[];
}

export function useBusinessesHealth() {
  return useQuery<BusinessesHealthResponse>({
    queryKey: ['superadmin-businesses', 'health'],
    queryFn: async () => {
      const { data } = await apiClient.get<BusinessesHealthResponse>(
        '/superadmin/businesses/health',
      );
      return data;
    },
    refetchInterval: 30000,
    retry: false,
  });
}

export function useBusinessDetail(id: string) {
  return useQuery<BusinessDetail>({
    queryKey: ['superadmin-business', id],
    queryFn: async () => {
      const { data } = await apiClient.get(`/superadmin/businesses/${id}`);
      return data;
    },
    enabled: !!id,
    refetchInterval: 20000,
  });
}

export function useBusinessUnifiedPayments(id: string) {
  return useQuery<UnifiedPaymentsResponse>({
    queryKey: ['superadmin-business-unified-payments', id],
    queryFn: async () => {
      const { data } = await apiClient.get<UnifiedPaymentsResponse>(`/superadmin/businesses/${id}/payments`);
      return data;
    },
    enabled: !!id,
    refetchInterval: 30000,
  });
}

export function useToggleBusiness() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.patch(`/superadmin/businesses/${id}/toggle`);
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        data.isActive ? 'Negocio activado' : 'Negocio desactivado'
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', data.id] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'summary'] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Error al cambiar estado del negocio');
    },
  });
}

export function useCreateBusiness() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateBusinessInput) => {
      const { data } = await apiClient.post('/superadmin/businesses', input);
      return data;
    },
    onSuccess: (data, variables) => {
      const createdOrgId = data?.organization?.id || variables.organizationId;
      toast.success(
        createdOrgId && !variables.encargado
          ? 'Sucursal creada y vinculada al grupo.'
          : createdOrgId && variables.branchMode === 'NEW_GROUP'
            ? 'Negocio y grupo creados exitosamente.'
            : 'Negocio y encargado creados exitosamente',
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'users'] });
      if (createdOrgId || variables.branchMode === 'NEW_GROUP' || variables.branchMode === 'EXISTING_GROUP') {
        queryClient.invalidateQueries({ queryKey: ['superadmin', 'organizations'] });
        if (createdOrgId) {
          queryClient.invalidateQueries({
            queryKey: ['superadmin', 'organizations', createdOrgId],
          });
        }
      }
      if (variables.sourceBusinessId) {
        queryClient.invalidateQueries({
          queryKey: ['superadmin-business', variables.sourceBusinessId],
        });
      }
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al crear el negocio';
      toast.error(errorText);
    },
  });
}

export interface UpdateBusinessInput {
  name?: string;
  accountType?: BusinessAccountType;
  accountTypeReason?: string;
  contact?: Partial<BusinessContact>;
  contactName?: string | null;
  contactRole?: string | null;
  contactPhone?: string | null;
  contactWhatsapp?: string | null;
  contactEmail?: string | null;
  contactAddress?: string | null;
  contactMunicipality?: string | null;
  contactDepartment?: string | null;
  contactTaxId?: string | null;
  contactNotes?: string | null;
  type?: string;
  phone?: string;
  posPhone?: string;
  whatsappNumber?: string;
  whatsappDisplay?: string;
  address?: string;
  posAddress?: string;
  taxId?: string;
  ruc?: string;
  logoUrl?: string;
  logo?: string;
  businessType?: BusinessType;
  commissionRate?: number;
  altCommissionRate?: number;
  altCommissionDistanceKm?: number;
  dispatchTimeoutMin?: number;
  isActive?: boolean;
  tracksBatches?: boolean;
  useListPrice?: boolean;
  twoStepSaleEnabled?: boolean;
  twoStepTicketTtlHours?: number;
  deliveryChannelEnabled?: boolean;
  pedidosYaChannelEnabled?: boolean;
  distributorFeaturesEnabled?: boolean;
  warrantiesEnabled?: boolean;
  warrantyReplacementPolicy?: 'CONTINUE_ORIGINAL' | 'RESTART';
  aiInvoiceScanEnabled?: boolean;
  aiInvoiceScanDailyLimit?: number;
  cobrosMultiUnitEnabled?: boolean;
  userPermissionsEnabled?: boolean;
  confirm?: boolean;
}

export function useUpdateBusiness() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: UpdateBusinessInput }) => {
      try {
        const res = await apiClient.patch(`/superadmin/businesses/${id}`, data);
        return res.data;
      } catch (err: any) {
        if (err?.response?.status === 404) {
          const res2 = await apiClient.patch(`/businesses/${id}`, data);
          return res2.data;
        }
        throw err;
      }
    },
    onSuccess: (data) => {
      toast.success('Datos del negocio actualizados');
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', data.id] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Error al actualizar el negocio');
    },
  });
}

export interface BusinessDeletionPreview {
  business: {
    id: string;
    name: string;
    type?: string | null;
    isActive: boolean;
  };
  counts: Record<string, number>;
  hasActiveSubscription: boolean;
  subscriptions?: Array<{
    product?: string;
    productType?: string;
    status: string;
  }>;
  blockedReason?: string | null;
}

export function useBusinessDeletionPreview(id: string, enabled: boolean = true) {
  return useQuery<BusinessDeletionPreview>({
    queryKey: ['superadmin-business-deletion-preview', id],
    queryFn: async () => {
      const { data } = await apiClient.get(`/superadmin/businesses/${id}/deletion-preview`);
      return data;
    },
    enabled: !!id && enabled,
    staleTime: 0,
    retry: false,
  });
}

export function useDeleteBusiness() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, confirmName }: { id: string; confirmName: string }) => {
      const { data } = await apiClient.delete(`/superadmin/businesses/${id}`, {
        data: { confirmName },
      });
      return data;
    },
    onSuccess: () => {
      toast.success('Negocio eliminado');
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses-summary'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin', 'summary'] });
    },
  });
}

export function useUpdateUserQuota() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, extraUserSlots }: { id: string; extraUserSlots: number }) => {
      const { data } = await apiClient.patch(`/superadmin/businesses/${id}/user-quota`, { extraUserSlots });
      return data;
    },
    onSuccess: (_, variables) => {
      toast.success('Cupo de usuarios actualizado');
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.id] });
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Error al actualizar cupo');
    },
  });
}

export function useBusinessCommissions(businessId: string, month?: number, year?: number) {
  return useQuery({
    queryKey: ['superadmin-business-commissions', businessId, month, year],
    queryFn: async () => {
      try {
        const { data } = await apiClient.get(`/superadmin/businesses/${businessId}/commissions`, {
          params: { month, year },
        });
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    enabled: !!businessId,
  });
}

export function useBusinessStatements(businessId: string) {
  return useQuery({
    queryKey: ['superadmin-business-statements', businessId],
    queryFn: async () => {
      try {
        const { data } = await apiClient.get(`/superadmin/businesses/${businessId}/statements`);
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    enabled: !!businessId,
  });
}

export interface PosDeviceItem {
  id: string;
  businessId: string;
  deviceId: string;
  name: string;
  platform?: string | null;
  appVersion?: string | null;
  status: 'ACTIVE' | 'REVOKED';
  category?: string;
  lastSeenAt: string | null;
  createdAt: string;
  revokedAt?: string | null;
  archivedAt?: string | null;
}

export interface UpdatePosSubscriptionInput {
  salonProfile?: 'RESTAURANTE' | 'TALLER' | null;
  maxDevices?: number | null;
  webAdminEnabled?: boolean;
  webBillingEnabled?: boolean;
  maxWebDevices?: number | null;
  maxMobileDevices?: number | null;
  webBillingMonthlyUsd?: number | null;
  backofficeTier?: 'BASIC' | 'PRO' | null;
  trialHours?: number | null;
  trialAction?: 'extend' | 'reset' | 'terminate' | null;
  extendHours?: number;
}

export function useUpdatePosSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      businessId,
      data,
    }: {
      businessId: string;
      data: UpdatePosSubscriptionInput;
    }) => {
      const res = await apiClient.patch(
        `/superadmin/businesses/${businessId}/pos-subscription`,
        data
      );
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success('Configuración POS actualizada');
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-products', variables.businessId] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al actualizar configuración POS';
      toast.error(errorText);
    },
  });
}

export interface PosDevicesSummary {
  active: number;
  revoked: number;
  archived: number;
}

export function useBusinessDevices(businessId: string, includeArchived = false) {
  return useQuery<PosDeviceItem[]>({
    queryKey: ['superadmin-business-devices', businessId, includeArchived],
    queryFn: async () => {
      try {
        const { data } = await apiClient.get(`/superadmin/businesses/${businessId}/devices`, {
          params: includeArchived ? { includeArchived: 'true' } : undefined,
        });
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    enabled: !!businessId,
    refetchInterval: 15000,
  });
}

export function useBusinessDevicesSummary(businessId: string) {
  return useQuery<PosDevicesSummary>({
    queryKey: ['superadmin-business-devices-summary', businessId],
    queryFn: async () => {
      try {
        const { data } = await apiClient.get<PosDevicesSummary>(
          `/superadmin/businesses/${businessId}/devices/summary`
        );
        return data;
      } catch {
        return { active: 0, revoked: 0, archived: 0 };
      }
    },
    enabled: !!businessId,
    refetchInterval: 15000,
  });
}

export function useUpdateBusinessDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      businessId,
      deviceId,
      data,
    }: {
      businessId: string;
      deviceId: string;
      data: { status?: 'ACTIVE' | 'REVOKED'; name?: string };
    }) => {
      const res = await apiClient.patch(
        `/superadmin/businesses/${businessId}/devices/${deviceId}`,
        data
      );
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success(
        variables.data.status === 'REVOKED'
          ? 'Equipo revocado exitosamente'
          : variables.data.status === 'ACTIVE'
          ? 'Equipo reactivado exitosamente'
          : 'Equipo actualizado exitosamente'
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices-summary', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al actualizar equipo';
      toast.error(errorText);
    },
  });
}

export function useArchiveBusinessDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ deviceId }: { businessId: string; deviceId: string }) => {
      const res = await apiClient.patch(`/pos/devices/${deviceId}/archive`);
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success('Equipo archivado exitosamente');
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices-summary', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al archivar equipo';
      toast.error(errorText);
    },
  });
}

export function useUnarchiveBusinessDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ deviceId }: { businessId: string; deviceId: string }) => {
      const res = await apiClient.patch(`/pos/devices/${deviceId}/unarchive`);
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success('Equipo desarchivado exitosamente');
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices-summary', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al desarchivar equipo';
      toast.error(errorText);
    },
  });
}

export function useArchiveRevokedDevices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ businessId }: { businessId: string }) => {
      const res = await apiClient.post<{ archived: number }>(
        `/superadmin/businesses/${businessId}/devices/archive-revoked`
      );
      return res.data;
    },
    onSuccess: (data, variables) => {
      toast.success(
        data.archived === 1
          ? '1 equipo revocado archivado exitosamente'
          : `${data.archived} equipos revocados archivados exitosamente`
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-devices-summary', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al archivar equipos revocados';
      toast.error(errorText);
    },
  });
}

export interface PosWebDeviceItem {
  id: string;
  businessId: string;
  deviceId: string;
  name: string;
  platform?: string | null;
  appVersion?: string | null;
  status: 'ACTIVE' | 'REVOKED';
  category?: string;
  userId?: string | null;
  userAgent?: string | null;
  ipAddress?: string | null;
  firstSeenAt: string;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt?: string;
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export function useBusinessWebDevices(businessId: string) {
  return useQuery<PosWebDeviceItem[]>({
    queryKey: ['superadmin-business-web-devices', businessId],
    queryFn: async () => {
      const { data } = await apiClient.get(`/superadmin/businesses/${businessId}/web-devices`);
      return Array.isArray(data) ? data : [];
    },
    enabled: !!businessId,
    refetchInterval: 15000,
  });
}

export function useUpdateBusinessWebDevice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      businessId,
      deviceId,
      data,
    }: {
      businessId: string;
      deviceId: string;
      data: { status?: 'ACTIVE' | 'REVOKED'; name?: string };
    }) => {
      const res = await apiClient.patch(
        `/superadmin/businesses/${businessId}/web-devices/${deviceId}`,
        data
      );
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success(
        variables.data.status === 'REVOKED'
          ? 'Dispositivo web revocado exitosamente'
          : 'Dispositivo web reactivado exitosamente'
      );
      queryClient.invalidateQueries({ queryKey: ['superadmin-business-web-devices', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-business', variables.businessId] });
      queryClient.invalidateQueries({ queryKey: ['superadmin-businesses'] });
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al actualizar dispositivo web';
      toast.error(errorText);
    },
  });
}

export function useCreateMobilePairingCode() {
  return useMutation({
    mutationFn: async ({ businessId }: { businessId?: string }) => {
      const res = await apiClient.post<{ code: string; expiresAt: string }>(
        '/pos/mobile-devices/pairing-codes',
        {},
        { params: businessId ? { businessId } : undefined }
      );
      return res.data;
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message;
      const errorText = Array.isArray(msg) ? msg.join(', ') : msg || 'Error al generar código de vinculación';
      toast.error(errorText);
    },
  });
}


