import { apiClient } from '../client';
import type { CobrosUnitSummary } from './cobros';

export interface Branch {
  id: string;
  name: string;
  slug?: string | null;
  role?: string;
  isOwner?: boolean;
  isPrimary?: boolean;
  organizationId?: string | null;
  organizationName?: string | null;
}

export type UserPermissionModuleKey =
  | 'pos'
  | 'cash_register'
  | 'catalog'
  | 'inventory'
  | 'purchases'
  | 'customers_credit'
  | 'expenses_finances'
  | 'reports'
  | 'settings'
  | 'users';

export type ModuleAccessLevel = 'NONE' | 'VIEW' | 'EDIT';

export type UserPermissionFlagKey = 'viewCosts' | 'voidOrReturn' | 'applyDiscounts';

export type ModulePermissionsMap = Record<UserPermissionModuleKey, ModuleAccessLevel>;
export type SensitiveFlagsMap = Record<UserPermissionFlagKey, boolean>;

export interface UserPermissionOverrides {
  modules: Partial<Record<UserPermissionModuleKey, ModuleAccessLevel>>;
  flags: Partial<Record<UserPermissionFlagKey, boolean>>;
}

export interface ResolvedUserPermissions {
  enabled: boolean;
  modules: ModulePermissionsMap;
  flags: SensitiveFlagsMap;
  overrides?: UserPermissionOverrides;
  version: number;
}

export interface AuthUserBusiness {
  id?: string;
  name?: string;
  posVertical?: string;
  tracksBatches?: boolean;
  sharedCatalogEnabled?: boolean;
  useListPrice?: boolean;
  defaultMarkupPct?: number | null;
  autoUpdatePriceOnPurchase?: boolean;
  twoStepSaleEnabled?: boolean;
  twoStepTicketTtlHours?: number;
  distributorFeaturesEnabled?: boolean;
  warrantiesEnabled?: boolean;
  warrantyReplacementPolicy?: 'CONTINUE_ORIGINAL' | 'RESTART' | 'NONE';
  warrantyMaxReplacementsPerUnit?: number | null;
  warrantyLimitAction?: 'BLOCK' | 'REQUIRE_AUTHORIZATION';
  activeProducts?: string[];
  cobrosEnabled?: boolean;
  cobrosVertical?: 'COLEGIO' | 'AGUA' | 'GENERICO' | null;
  cobrosMultiUnitEnabled?: boolean;
  userPermissionsEnabled?: boolean;
  cobrosUnits?: CobrosUnitSummary[];
  salonProfile?: string | null;
  salonLabels?: Record<string, any> | null;
  [key: string]: any;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  businessId: string;
  isOrgOwner?: boolean;
  organizationId?: string | null;
  business?: AuthUserBusiness | null;
  permissions?: ResolvedUserPermissions;
}

export interface AuthLoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  branches?: Branch[];
}

export interface AuthMeResponse extends AuthUser {
  business?: AuthUserBusiness | null;
  branches?: Branch[];
}

export const login = async (email: string, password: string): Promise<AuthLoginResponse> => {
  const res = await apiClient.post('/auth/login', { email, password });
  return res.data;
};

export const switchBranch = async (businessId: string): Promise<AuthLoginResponse> => {
  const res = await apiClient.post('/auth/switch-branch', { businessId });
  return res.data;
};

export const getBranches = async (): Promise<Branch[]> => {
  const res = await apiClient.get('/auth/branches');
  return res.data;
};

export const getAuthMe = async (): Promise<AuthMeResponse> => {
  const res = await apiClient.get('/auth/me');
  return res.data;
};

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResponse extends AuthLoginResponse {
  message: string;
}

export const refresh = async (refreshToken: string): Promise<AuthLoginResponse> => {
  const res = await apiClient.post('/auth/refresh', { refreshToken });
  return res.data as AuthLoginResponse;
};

export const changeMyPassword = async (
  data: ChangePasswordDto,
): Promise<ChangePasswordResponse> => {
  const res = await apiClient.post('/auth/change-password', data);
  return res.data as ChangePasswordResponse;
};
