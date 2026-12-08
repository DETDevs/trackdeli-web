import { apiClient } from '../client';

export interface OrganizationListOwner {
  userId: string;
  name: string;
  email: string;
}

export interface OrganizationListItem {
  id: string;
  name: string;
  businessCount: number;
  sharedCatalogEnabled?: boolean;
  industry: {
    id: string;
    name: string;
  } | null;
  owners: OrganizationListOwner[];
  createdAt?: string;
}

export interface SharedCatalogConflictProduct {
  businessId: string;
  businessName: string;
  productId: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  price: number;
}

export interface SharedCatalogConflict {
  code: string;
  matchKeyType?: 'barcode' | 'sku';
  matchKey?: string;
  reason: string;
  products: SharedCatalogConflictProduct[];
}

export interface SharedCatalogActivationSummary {
  matchedProducts: number;
  productsToCopy: number;
  productsCopied: number;
  matchedCategories: number;
  categoriesToCopy: number;
  categoriesCopied: number;
  conflictsCount: number;
}

export interface SharedCatalogMatchedItem {
  sharedProductId: string;
  matchKeyType: 'barcode' | 'sku';
  matchKey: string;
  name: string;
  pricesDiffer: boolean;
  branches: Array<{
    businessId: string;
    businessName: string;
    productId: string;
    price: number;
  }>;
}

export interface SharedCatalogToCopyItem {
  sharedProductId: string;
  productId: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  fromBusinessId: string;
  fromBusinessName: string;
  toBusinessId: string;
  toBusinessName: string;
}

export interface SharedCatalogActivationResult {
  dryRun: boolean;
  organizationId: string;
  sharedCatalogEnabled: boolean;
  summary: SharedCatalogActivationSummary;
  matched?: SharedCatalogMatchedItem[];
  toCopy?: SharedCatalogToCopyItem[];
  conflicts: SharedCatalogConflict[];
}

export interface OrganizationOwner {
  id: string;
  organizationId: string;
  userId: string;
  createdAt?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    businessId?: string | null;
    isActive?: boolean;
  };
}

export interface OrganizationBranchPlan {
  saleModality: string;
  paymentType?: string | null;
  agreementStatus?: string | null;
  totalAmount?: number | null;
  currency?: string;
  monthlyAmountUsd?: number | null;
  activeProducts?: string[];
  maxDevices?: number | null;
  maxWebDevices?: number | null;
  maxMobileDevices?: number | null;
}

export interface OrganizationBranchBilling {
  status: string;
  dueDate?: string | null;
  daysUntilDue?: number | null;
  coverageSource?: string | null;
  isTrial?: boolean;
  commercialOverdue?: boolean;
  isCommercialBlocked?: boolean;
}

export interface OrganizationBranch {
  id: string;
  name: string;
  slug?: string | null;
  isActive?: boolean;
  isPrimary?: boolean;
  type?: string | null;
  accountType?: string | null;
  businessType?: string;
  industryId?: string | null;
  industry?: {
    id: string;
    name: string;
  } | null;
  plan?: OrganizationBranchPlan;
  billing?: OrganizationBranchBilling;
}

export interface Organization {
  id: string;
  name: string;
  industryId?: string | null;
  businessCount?: number;
  sharedCatalogEnabled?: boolean;
  createdAt?: string;
  updatedAt?: string;
  industry?: {
    id: string;
    name: string;
  } | null;
  businesses?: OrganizationBranch[];
  owners?: OrganizationOwner[];
  accesses?: OrganizationAccess[];
}

export interface OrganizationAccess {
  id: string;
  organizationId?: string;
  userId: string;
  businessId: string;
  role?: string | null;
  createdAt?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    businessId?: string | null;
  };
  business?: {
    id: string;
    name: string;
    slug?: string | null;
  };
}

export const createOrganization = async (name: string): Promise<Organization> => {
  const res = await apiClient.post('/superadmin/organizations', { name });
  return res.data;
};

export const getOrganizations = async (): Promise<OrganizationListItem[]> => {
  const res = await apiClient.get('/superadmin/organizations');
  return res.data;
};

export const getOrganization = async (id: string): Promise<Organization> => {
  const res = await apiClient.get(`/superadmin/organizations/${id}`);
  return res.data;
};

export const deleteOrganization = async (id: string): Promise<{ deleted?: boolean; success?: boolean }> => {
  const res = await apiClient.delete(`/superadmin/organizations/${id}`);
  return res.data;
};

export const setBusinessOrganization = async (
  businessId: string,
  organizationId: string | null
): Promise<{ success: boolean; organizationId: string | null }> => {
  const res = await apiClient.patch(`/superadmin/businesses/${businessId}/organization`, {
    organizationId,
  });
  return res.data;
};

export const grantOrganizationAccess = async (
  organizationId: string,
  data: { userId: string; businessId: string; role?: string }
): Promise<OrganizationAccess> => {
  const res = await apiClient.post(`/superadmin/organizations/${organizationId}/access`, data);
  return res.data;
};

export const revokeOrganizationAccess = async (
  organizationId: string,
  accessId: string
): Promise<{ success: boolean }> => {
  const res = await apiClient.delete(`/superadmin/organizations/${organizationId}/access/${accessId}`);
  return res.data;
};

export const addOrganizationOwner = async (
  organizationId: string,
  userId: string
): Promise<OrganizationOwner> => {
  const res = await apiClient.post(`/superadmin/organizations/${organizationId}/owners`, {
    userId,
  });
  return res.data;
};

export const removeOrganizationOwner = async (
  organizationId: string,
  userId: string
): Promise<{ success: boolean }> => {
  const res = await apiClient.delete(`/superadmin/organizations/${organizationId}/owners/${userId}`);
  return res.data;
};

export const activateOrganizationSharedCatalog = async (
  organizationId: string,
  dryRun: boolean = false
): Promise<SharedCatalogActivationResult> => {
  const res = await apiClient.post<SharedCatalogActivationResult>(
    `/superadmin/organizations/${organizationId}/shared-catalog`,
    { dryRun },
    { params: dryRun ? { dryRun: 'true' } : undefined }
  );
  return res.data;
};

