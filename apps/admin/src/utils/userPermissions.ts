import { useMemo } from 'react';
import type {
  AuthUser,
  ModuleAccessLevel,
  UserPermissionFlagKey,
  UserPermissionModuleKey,
} from 'api-client';
import { useAuthStore } from '../store/auth.store';

export const MODULE_LEVEL_RANK: Record<ModuleAccessLevel, number> = {
  NONE: 0,
  VIEW: 1,
  EDIT: 2,
};

export interface PermissionModuleMeta {
  key: UserPermissionModuleKey;
  label: string;
  maxLevel: ModuleAccessLevel;
}

export const FALLBACK_PERMISSION_MODULES: readonly PermissionModuleMeta[] = [
  { key: 'pos', label: 'Punto de venta', maxLevel: 'EDIT' },
  { key: 'cash_register', label: 'Caja y turnos', maxLevel: 'EDIT' },
  { key: 'catalog', label: 'Catálogo', maxLevel: 'EDIT' },
  { key: 'inventory', label: 'Inventario', maxLevel: 'EDIT' },
  { key: 'purchases', label: 'Compras y proveedores', maxLevel: 'EDIT' },
  { key: 'customers_credit', label: 'Clientes y crédito', maxLevel: 'EDIT' },
  { key: 'expenses_finances', label: 'Gastos y finanzas', maxLevel: 'EDIT' },
  { key: 'reports', label: 'Reportes', maxLevel: 'VIEW' },
  { key: 'settings', label: 'Configuración', maxLevel: 'EDIT' },
  { key: 'users', label: 'Usuarios', maxLevel: 'EDIT' },
] as const;

export const FALLBACK_PERMISSION_FLAGS: ReadonlyArray<{
  key: UserPermissionFlagKey;
  label: string;
}> = [
  { key: 'viewCosts', label: 'Ver costos y utilidades' },
  { key: 'voidOrReturn', label: 'Anular o devolver' },
  { key: 'applyDiscounts', label: 'Aplicar descuentos' },
] as const;

export const CUSTOMIZABLE_ROLES = new Set(['ENCARGADO', 'CAJERO', 'VENDEDOR']);

export function isUserPermissionsEnabled(
  user?: AuthUser | null,
  business?: { userPermissionsEnabled?: boolean } | null,
): boolean {
  if (typeof business?.userPermissionsEnabled === 'boolean') {
    return business.userPermissionsEnabled;
  }
  if (typeof user?.permissions?.enabled === 'boolean') {
    return user.permissions.enabled;
  }
  return Boolean(user?.business?.userPermissionsEnabled);
}

/**
 * Devuelve la excepción explícita del módulo si el interruptor está activo y el usuario
 * tiene una excepción guardada para ese módulo; si no, `undefined`.
 */
export function getModuleOverride(
  user: AuthUser | null | undefined,
  module: UserPermissionModuleKey,
): ModuleAccessLevel | undefined {
  if (!user?.permissions?.enabled) return undefined;
  return user.permissions.overrides?.modules?.[module];
}

/**
 * Devuelve la excepción explícita de un interruptor delicado si el interruptor está activo
 * y existe una excepción guardada; si no, `undefined`.
 */
export function getFlagOverride(
  user: AuthUser | null | undefined,
  flag: UserPermissionFlagKey,
): boolean | undefined {
  if (!user?.permissions?.enabled) return undefined;
  return user.permissions.overrides?.flags?.[flag];
}

/**
 * Regla #1 (400d/400e):
 * Si el interruptor del negocio está apagado O el módulo NO está en `permissions.overrides`,
 * devuelve exactamente `legacyAllowed` (comportamiento actual por rol).
 * Solo cuando existe una excepción en `permissions.overrides.modules[module]` se usa su nivel.
 */
export function hasModuleAccess(
  user: AuthUser | null | undefined,
  module: UserPermissionModuleKey,
  requiredLevel: Exclude<ModuleAccessLevel, 'NONE'>,
  legacyAllowed: boolean,
): boolean {
  const override = getModuleOverride(user, module);
  if (override === undefined) return legacyAllowed;
  return MODULE_LEVEL_RANK[override] >= MODULE_LEVEL_RANK[requiredLevel];
}

/**
 * Regla #1 para interruptores delicados (`viewCosts`, `voidOrReturn`, `applyDiscounts`):
 * Si no está en `permissions.overrides.flags`, devuelve `legacyAllowed`.
 */
export function hasFlagAccess(
  user: AuthUser | null | undefined,
  flag: UserPermissionFlagKey,
  legacyAllowed: boolean,
): boolean {
  const override = getFlagOverride(user, flag);
  if (override === undefined) return legacyAllowed;
  return Boolean(override);
}

/**
 * Nivel efectivo del actor para limitar lo que puede otorgar a otros usuarios
 * ("nadie da más de lo que tiene").
 */
export function getActorEffectiveModuleLevel(
  user: AuthUser | null | undefined,
  isOrgOwner: boolean,
  module: UserPermissionModuleKey,
): ModuleAccessLevel {
  if (!user) return 'NONE';
  if (isOrgOwner || user.role === 'SUPERADMIN') {
    return module === 'reports' ? 'VIEW' : 'EDIT';
  }
  const effective = user.permissions?.modules?.[module];
  if (effective) return effective;
  if (user.role === 'ENCARGADO') {
    return module === 'reports' ? 'VIEW' : 'EDIT';
  }
  return 'NONE';
}

export function getActorEffectiveFlag(
  user: AuthUser | null | undefined,
  isOrgOwner: boolean,
  flag: UserPermissionFlagKey,
): boolean {
  if (!user) return false;
  if (isOrgOwner || user.role === 'SUPERADMIN') return true;
  if (typeof user.permissions?.flags?.[flag] === 'boolean') {
    return user.permissions.flags[flag];
  }
  return user.role === 'ENCARGADO';
}

export function isTargetRoleCustomizable(
  role?: string | null,
  isOrgOwner?: boolean,
): boolean {
  if (!role || isOrgOwner) return false;
  return CUSTOMIZABLE_ROLES.has(String(role).toUpperCase());
}

/**
 * Determina si el usuario actual puede abrir/editar permisos de `target` en la sucursal activa.
 */
export function canManageTargetPermissions(params: {
  actor: AuthUser | null | undefined;
  actorIsOrgOwner: boolean;
  businessEnabled: boolean;
  target: {
    id: string;
    role: string;
    isOrgOwner?: boolean;
    isVisiting?: boolean;
  };
}): { canView: boolean; canEdit: boolean } {
  const { actor, actorIsOrgOwner, businessEnabled, target } = params;
  if (!businessEnabled || !actor) return { canView: false, canEdit: false };
  if (target.id === actor.id) return { canView: false, canEdit: false };
  if (target.isOrgOwner || target.isVisiting) return { canView: false, canEdit: false };
  if (!isTargetRoleCustomizable(target.role, target.isOrgOwner)) {
    return { canView: false, canEdit: false };
  }

  const isSuperAdmin = actor.role === 'SUPERADMIN';
  const isPosManager = isSuperAdmin || actor.role === 'ENCARGADO';
  const actorCanViewUsers = hasModuleAccess(actor, 'users', 'VIEW', isPosManager);
  if (!actorCanViewUsers) return { canView: false, canEdit: false };

  const actorCanEditUsers = hasModuleAccess(actor, 'users', 'EDIT', isPosManager);
  const canManageHierarchy =
    isSuperAdmin ||
    actorIsOrgOwner ||
    (actor.role === 'ENCARGADO' && target.role !== 'ENCARGADO');

  return {
    canView: true,
    canEdit: Boolean(actorCanEditUsers && canManageHierarchy),
  };
}

export interface RouteAccessContext {
  user: AuthUser | null | undefined;
  isPosActive: boolean;
  isDeliveryActive: boolean;
  webAdminEnabled: boolean;
  webBillingEnabled: boolean;
  hasCarteraCobro: boolean;
  isRestaurant: boolean;
  canSeeTransfers: boolean;
  canSeePreventa: boolean;
  canSeePreventaEntregas: boolean;
  businessType?: string | null;
}

/**
 * Evalúa si el usuario tiene permiso para acceder a una ruta del panel admin,
 * respetando `permissions.overrides` (solo lo que está en overrides cambia la regla de hoy).
 */
export function canAccessAdminRoute(
  pathname: string,
  ctx: RouteAccessContext,
): boolean {
  const {
    user,
    isPosActive,
    isDeliveryActive,
    webAdminEnabled,
    webBillingEnabled,
    hasCarteraCobro,
    isRestaurant,
    canSeeTransfers,
    canSeePreventa,
    canSeePreventaEntregas,
    businessType,
  } = ctx;

  const role = String(user?.role || '').toUpperCase();
  const isSuperAdmin = role === 'SUPERADMIN';
  const isPosManager = isSuperAdmin || role === 'ENCARGADO';
  const isCajero = role === 'CAJERO';
  const isVendedor = role === 'VENDEDOR';

  // Si el negocio no tiene permisos por usuario habilitados o el rol no es personalizable,
  // delegamos al comportamiento legado de AppLayout.
  if (!user?.permissions?.enabled || !CUSTOMIZABLE_ROLES.has(role) || user.isOrgOwner) {
    return true;
  }

  // Punto de venta web
  if (pathname === '/pos/cobrar') {
    if (!isPosActive || !webBillingEnabled) return false;
    const legacy = isPosManager || isCajero;
    return hasModuleAccess(user, 'pos', 'VIEW', legacy);
  }

  // Salón (mesas)
  if (pathname.startsWith('/pos/tables')) {
    if (!isPosActive || !webAdminEnabled || !isRestaurant) return false;
    const legacy = isPosManager || isCajero;
    return hasModuleAccess(user, 'pos', 'VIEW', legacy);
  }

  // Historial de ventas
  if (pathname.startsWith('/pos/sales')) {
    if (!isPosActive || !webAdminEnabled) return false;
    const legacy = isPosManager || isCajero;
    return hasModuleAccess(user, 'pos', 'VIEW', legacy);
  }

  // Proformas
  if (pathname.startsWith('/pos/quotes')) {
    if (!isPosActive || !webAdminEnabled) return false;
    const legacy = isPosManager || isCajero || isVendedor;
    return hasModuleAccess(user, 'pos', 'VIEW', legacy);
  }

  // Caja y turnos
  if (pathname.startsWith('/pos/cash-registers')) {
    if (!isPosActive || !webAdminEnabled) return false;
    const legacy = isPosManager || isCajero;
    return hasModuleAccess(user, 'cash_register', 'VIEW', legacy);
  }

  // Catálogo e Inventario (/pos/inventory)
  if (pathname.startsWith('/pos/inventory')) {
    if (!isPosActive || !webAdminEnabled) return false;
    const canCatalog = hasModuleAccess(user, 'catalog', 'VIEW', isPosManager || isCajero);
    const canInventory = hasModuleAccess(user, 'inventory', 'VIEW', isPosManager);
    return canCatalog || canInventory;
  }

  // Promociones y Etiquetas (módulo catalog)
  if (pathname.startsWith('/pos/promotions') || pathname.startsWith('/pos/labels')) {
    if (!isPosActive || !webAdminEnabled) return false;
    return hasModuleAccess(user, 'catalog', 'VIEW', isPosManager);
  }

  // Traslados entre sucursales (módulo inventory)
  if (pathname.startsWith('/pos/transfers')) {
    if (!canSeeTransfers) return false;
    return hasModuleAccess(user, 'inventory', 'VIEW', isPosManager);
  }

  // Compras y proveedores
  if (pathname.startsWith('/pos/purchases')) {
    if (!isPosActive || !webAdminEnabled) return false;
    return hasModuleAccess(user, 'purchases', 'VIEW', isPosManager);
  }

  // Clientes y crédito
  if (pathname === '/customers' || pathname.startsWith('/customers/')) {
    if (!(isPosActive || isDeliveryActive || hasCarteraCobro)) return false;
    return hasModuleAccess(user, 'customers_credit', 'VIEW', isPosManager);
  }

  // Gastos y finanzas
  if (pathname === '/finances' || pathname === '/pos/finances') {
    if (!hasCarteraCobro) return false;
    return hasModuleAccess(user, 'expenses_finances', 'VIEW', isPosManager);
  }

  // Resumen / Reportes / Más vendidos (módulo reports)
  if (
    pathname === '/pos/dashboard' ||
    pathname.startsWith('/pos/reports') ||
    pathname === '/reports' ||
    pathname.startsWith('/pos/analytics')
  ) {
    if (pathname === '/pos/dashboard' && !(isPosActive && webAdminEnabled)) return false;
    if (pathname.startsWith('/pos/analytics') && !(isPosActive && webAdminEnabled)) return false;
    if ((pathname.startsWith('/pos/reports') || pathname === '/reports') && !(isPosActive || isDeliveryActive)) {
      return false;
    }
    return hasModuleAccess(user, 'reports', 'VIEW', isPosManager);
  }

  // Equipo / Usuarios
  if (pathname === '/team') {
    if (businessType === 'EMPRESA_RIDERS') return false;
    return hasModuleAccess(user, 'users', 'VIEW', isPosManager);
  }

  // Configuración
  if (pathname === '/settings') {
    const legacy = isPosManager || isCajero;
    return hasModuleAccess(user, 'settings', 'VIEW', legacy);
  }

  // Preventa (mantiene reglas actuales)
  if (pathname.startsWith('/preventa')) {
    if (pathname === '/preventa/entregas' && canSeePreventaEntregas) return true;
    return canSeePreventa;
  }

  // Rutas de Delivery (/dashboard, /orders, /clients, /staff, /invites, /commissions)
  if (
    pathname === '/dashboard' ||
    pathname.startsWith('/orders') ||
    pathname === '/clients' ||
    pathname === '/staff' ||
    pathname === '/invites' ||
    pathname === '/commissions'
  ) {
    return isPosManager && isDeliveryActive;
  }

  return true;
}

/**
 * Elige la ruta por defecto permitida para el usuario evitando bucles de redirección.
 */
export function getDefaultAllowedAdminRoute(ctx: RouteAccessContext): string {
  const role = String(ctx.user?.role || '').toUpperCase();

  // Orden preferido según rol (si la ruta preferida está permitida, va ahí primero)
  const candidates: string[] =
    role === 'CAJERO'
      ? [
          '/pos/cobrar',
          '/pos/cash-registers',
          '/pos/inventory',
          '/pos/sales',
          '/pos/quotes',
          '/customers',
          '/finances',
          '/pos/purchases',
          '/pos/reports',
          '/pos/dashboard',
          '/team',
          '/settings',
        ]
      : role === 'VENDEDOR'
        ? [
            '/pos/quotes',
            '/pos/cobrar',
            '/pos/sales',
            '/pos/inventory',
            '/customers',
            '/finances',
            '/pos/purchases',
            '/pos/reports',
            '/pos/dashboard',
            '/pos/cash-registers',
            '/team',
            '/settings',
          ]
        : [
            ctx.isPosActive ? '/pos/dashboard' : '/dashboard',
            '/pos/cobrar',
            '/pos/sales',
            '/pos/cash-registers',
            '/pos/inventory',
            '/pos/purchases',
            '/customers',
            '/finances',
            '/pos/reports',
            '/team',
            '/settings',
            '/dashboard',
          ];

  for (const path of candidates) {
    if (canAccessAdminRoute(path, ctx)) {
      return path;
    }
  }

  return role === 'VENDEDOR'
    ? '/pos/quotes'
    : role === 'CAJERO'
      ? '/pos/cobrar'
      : ctx.isPosActive
        ? '/pos/dashboard'
        : '/dashboard';
}

/**
 * Hook único de permisos para las pantallas y componentes de apps/admin.
 */
export function useUserPermissions(business?: { userPermissionsEnabled?: boolean } | null) {
  const user = useAuthStore((s) => s.user);
  const branches = useAuthStore((s) => s.branches);

  return useMemo(() => {
    const activeBranch = branches.find((b) => b.id === user?.businessId);
    const isOrgOwner = Boolean(user?.isOrgOwner || activeBranch?.isOwner);
    const role = String(user?.role || '').toUpperCase();
    const isSuperAdmin = role === 'SUPERADMIN';
    const isPosManager = isSuperAdmin || role === 'ENCARGADO';
    const isCajero = role === 'CAJERO';
    const isVendedor = role === 'VENDEDOR';
    const enabled = isUserPermissionsEnabled(user, business);

    const canView = (
      module: UserPermissionModuleKey,
      legacyAllowed: boolean,
    ) => hasModuleAccess(user, module, 'VIEW', legacyAllowed);

    const canEdit = (
      module: UserPermissionModuleKey,
      legacyAllowed: boolean,
    ) => hasModuleAccess(user, module, 'EDIT', legacyAllowed);

    const canFlag = (flag: UserPermissionFlagKey, legacyAllowed: boolean) =>
      hasFlagAccess(user, flag, legacyAllowed);

    const moduleOverride = (module: UserPermissionModuleKey) =>
      getModuleOverride(user, module);

    const flagOverride = (flag: UserPermissionFlagKey) =>
      getFlagOverride(user, flag);

    return {
      user,
      role,
      isOrgOwner,
      isSuperAdmin,
      isPosManager,
      isCajero,
      isVendedor,
      enabled,
      canView,
      canEdit,
      canFlag,
      moduleOverride,
      flagOverride,
      // Atajos semánticos con fallback exacto al rol actual
      canViewCosts: canFlag('viewCosts', isPosManager),
      canVoidOrReturn: canFlag('voidOrReturn', isPosManager || isCajero),
      canApplyDiscounts: (policyDiscountsEnabled: boolean) =>
        policyDiscountsEnabled && canFlag('applyDiscounts', true),
    };
  }, [user, branches, business?.userPermissionsEnabled]);
}
