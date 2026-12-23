import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Storefront,
  ShoppingCartSimple,
  CashRegister,
  Package,
  Receipt,
  FileText,
  HandCoins,
  Users,
  ChartBar,
  TrendUp,
  Gear,
  CaretLeft,
  CaretRight,
  CaretDown,
  SignOut,
  X,
  ListChecks,
  Plus,
  Buildings,
  Motorcycle,
  Link as LinkIcon,
  Coins,
  Truck,
  ForkKnife,
  Tag,
  Barcode,
  MapPinLine,
  ArrowsLeftRight,
  House,
  Key,
} from '@phosphor-icons/react';
import { ThemeSelector, useAppTheme } from 'ui';
import { hasModuleAccess } from '../../utils/userPermissions';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenChangePassword?: () => void;
  onLogout: () => void;
  user?: any;
  roleLabel?: string;
  business?: any;
  businessName?: string;
  isPosActive: boolean;
  webAdminEnabled: boolean;
  webBillingEnabled?: boolean;
  canCobrar: boolean;
  isPosManager: boolean;
  isCajero: boolean;
  isVendedor: boolean;
  isRestaurant: boolean;
  isDeliveryActive: boolean;
  hasCarteraCobro: boolean;
  canSeePreventa?: boolean;
  canSeePreventaEntregas?: boolean;
  isPreventista?: boolean;
  canSeeTransfers?: boolean;
  pendingTransfersCount?: number;
  isCobrosOnly?: boolean;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  show: boolean;
  end?: boolean;
  activePrefix?: string;
  badge?: number;
}

interface NavGroup {
  id: string;
  label: string;
  icon: React.ElementType;
  items: NavItem[];
}

const GROUPS_STORAGE_KEY = 'trackdeli_sidebar_open_groups_v1';

const DEFAULT_OPEN_GROUPS: Record<string, boolean> = {
  ventas: false,
  inventario: false,
  delivery: false,
  analisis: false,
  negocio: false,
};

function loadOpenGroups(): Record<string, boolean> {
  if (typeof window === 'undefined') return DEFAULT_OPEN_GROUPS;
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (!raw) return DEFAULT_OPEN_GROUPS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_OPEN_GROUPS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return DEFAULT_OPEN_GROUPS;
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenChangePassword,
  onLogout,
  user,
  roleLabel,
  business,
  businessName,
  isPosActive,
  webAdminEnabled,
  webBillingEnabled = false,
  canCobrar,
  isPosManager,
  isCajero,
  isVendedor,
  isRestaurant,
  isDeliveryActive,
  hasCarteraCobro,
  canSeePreventa = false,
  canSeePreventaEntregas = false,
  isPreventista = false,
  canSeeTransfers = false,
  pendingTransfersCount = 0,
  isCobrosOnly = false,
}) => {
  const location = useLocation();
  const { theme, setTheme } = useAppTheme();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(loadOpenGroups);

  const isItemActive = (item: NavItem) =>
    item.end
      ? location.pathname === item.to
      : location.pathname.startsWith(item.activePrefix || item.to);

  // Ítems planos para roles operativos cortos (CAJERO, VENDEDOR, PREVENTISTA)
  // Regla #1 (400d/400e): solo lo que está en permissions.overrides modifica los ítems por rol.
  const flatOperationalItems: NavItem[] = useMemo(() => {
    if (isPreventista) {
      return [
        {
          to: '/preventa/inicio',
          label: 'Inicio',
          icon: MapPinLine,
          show: true,
        },
      ];
    }

    const canViewPos = hasModuleAccess(user, 'pos', 'VIEW', isCajero || isVendedor);
    const canViewCashRegister = hasModuleAccess(user, 'cash_register', 'VIEW', isCajero);
    const canViewCatalogOrInv =
      hasModuleAccess(user, 'catalog', 'VIEW', isCajero) ||
      hasModuleAccess(user, 'inventory', 'VIEW', false);
    const canViewPurchases = hasModuleAccess(user, 'purchases', 'VIEW', false);
    const canViewCustomers = hasModuleAccess(user, 'customers_credit', 'VIEW', false);
    const canViewFinances = hasModuleAccess(user, 'expenses_finances', 'VIEW', false);
    const canViewReports = hasModuleAccess(user, 'reports', 'VIEW', false);
    const canViewUsers = hasModuleAccess(user, 'users', 'VIEW', false);
    const canViewSettingsMenu = hasModuleAccess(user, 'settings', 'VIEW', false);
    const canViewCatalogExtras = hasModuleAccess(user, 'catalog', 'VIEW', false);
    const canViewInventoryExtras = hasModuleAccess(user, 'inventory', 'VIEW', false);

    if (isVendedor) {
      return [
        {
          to: '/pos/dashboard',
          label: 'Resumen',
          icon: Storefront,
          show: Boolean(isPosActive && webAdminEnabled && canViewReports),
        },
        {
          to: '/pos/cobrar',
          label: 'Punto de venta',
          icon: ShoppingCartSimple,
          show: Boolean(
            isPosActive &&
              webBillingEnabled &&
              canCobrar &&
              hasModuleAccess(user, 'pos', 'VIEW', false),
          ),
        },
        {
          to: '/pos/quotes',
          label: 'Proformas',
          icon: FileText,
          show: Boolean(isPosActive && webAdminEnabled && canViewPos),
        },
        {
          to: '/pos/sales',
          label: 'Historial de ventas',
          icon: Receipt,
          show: Boolean(
            isPosActive && webAdminEnabled && hasModuleAccess(user, 'pos', 'VIEW', false),
          ),
        },
        {
          to: '/pos/cash-registers',
          label: 'Caja y turnos',
          icon: CashRegister,
          show: Boolean(isPosActive && webAdminEnabled && canViewCashRegister),
        },
        {
          to: '/pos/inventory',
          label: 'Catálogo',
          icon: Package,
          show: Boolean(isPosActive && webAdminEnabled && canViewCatalogOrInv),
        },
        {
          to: '/pos/purchases',
          label: 'Compras',
          icon: Truck,
          show: Boolean(isPosActive && webAdminEnabled && canViewPurchases),
        },
        {
          to: '/pos/transfers',
          label: 'Traslados',
          icon: ArrowsLeftRight,
          show: Boolean(isPosActive && webAdminEnabled && canSeeTransfers && canViewInventoryExtras),
          badge: pendingTransfersCount > 0 ? pendingTransfersCount : undefined,
        },
        {
          to: '/pos/promotions',
          label: 'Promociones',
          icon: Tag,
          show: Boolean(isPosActive && webAdminEnabled && canViewCatalogExtras),
        },
        {
          to: '/pos/labels',
          label: 'Imprimir etiquetas',
          icon: Barcode,
          show: Boolean(isPosActive && webAdminEnabled && canViewCatalogExtras),
        },
        {
          to: '/customers',
          label: 'Clientes',
          icon: Users,
          show: Boolean((isPosActive || isDeliveryActive || hasCarteraCobro) && canViewCustomers),
          end: true,
        },
        {
          to: '/finances',
          label: 'Finanzas',
          icon: HandCoins,
          show: Boolean(hasCarteraCobro && canViewFinances),
        },
        {
          to: '/pos/reports',
          label: 'Reportes',
          icon: ChartBar,
          show: Boolean((isPosActive || isDeliveryActive) && canViewReports),
        },
        {
          to: '/pos/analytics',
          label: 'Más vendidos',
          icon: TrendUp,
          show: Boolean(isPosActive && webAdminEnabled && canViewReports),
        },
        {
          to: '/team',
          label: 'Mi equipo',
          icon: Users,
          show: Boolean(business?.businessType !== 'EMPRESA_RIDERS' && canViewUsers),
        },
        {
          to: '/settings',
          label: 'Configuración',
          icon: Gear,
          show: Boolean(canViewSettingsMenu),
        },
      ].filter((i) => i.show);
    }

    // CAJERO
    return [
      {
        to: '/pos/dashboard',
        label: 'Resumen',
        icon: Storefront,
        show: Boolean(isPosActive && webAdminEnabled && canViewReports),
      },
      {
        to: '/pos/cobrar',
        label: 'Punto de venta',
        icon: ShoppingCartSimple,
        show: Boolean(isPosActive && webBillingEnabled && canCobrar && canViewPos),
      },
      {
        to: '/pos/tables',
        label: 'Salón',
        icon: ForkKnife,
        show: Boolean(isPosActive && webAdminEnabled && isRestaurant && canViewPos),
      },
      {
        to: '/pos/cash-registers',
        label: 'Caja y turnos',
        icon: CashRegister,
        show: Boolean(isPosActive && webAdminEnabled && canViewCashRegister),
      },
      {
        to: '/pos/inventory',
        label: 'Catálogo',
        icon: Package,
        show: Boolean(isPosActive && webAdminEnabled && canViewCatalogOrInv),
      },
      {
        to: '/pos/sales',
        label: 'Historial de ventas',
        icon: Receipt,
        show: Boolean(isPosActive && webAdminEnabled && canViewPos),
      },
      {
        to: '/pos/quotes',
        label: 'Proformas',
        icon: FileText,
        show: Boolean(isPosActive && webAdminEnabled && canViewPos),
      },
      {
        to: '/preventa/entregas',
        label: 'Entregas de preventa',
        icon: Truck,
        show: Boolean(canSeePreventaEntregas),
      },
      {
        to: '/pos/purchases',
        label: 'Compras',
        icon: Truck,
        show: Boolean(isPosActive && webAdminEnabled && canViewPurchases),
      },
      {
        to: '/pos/transfers',
        label: 'Traslados',
        icon: ArrowsLeftRight,
        show: Boolean(isPosActive && webAdminEnabled && canSeeTransfers && canViewInventoryExtras),
        badge: pendingTransfersCount > 0 ? pendingTransfersCount : undefined,
      },
      {
        to: '/pos/promotions',
        label: 'Promociones',
        icon: Tag,
        show: Boolean(isPosActive && webAdminEnabled && canViewCatalogExtras),
      },
      {
        to: '/pos/labels',
        label: 'Imprimir etiquetas',
        icon: Barcode,
        show: Boolean(isPosActive && webAdminEnabled && canViewCatalogExtras),
      },
      {
        to: '/customers',
        label: 'Clientes',
        icon: Users,
        show: Boolean((isPosActive || isDeliveryActive || hasCarteraCobro) && canViewCustomers),
        end: true,
      },
      {
        to: '/finances',
        label: 'Finanzas',
        icon: HandCoins,
        show: Boolean(hasCarteraCobro && canViewFinances),
      },
      {
        to: '/pos/reports',
        label: 'Reportes',
        icon: ChartBar,
        show: Boolean((isPosActive || isDeliveryActive) && canViewReports),
      },
      {
        to: '/pos/analytics',
        label: 'Más vendidos',
        icon: TrendUp,
        show: Boolean(isPosActive && webAdminEnabled && canViewReports),
      },
      {
        to: '/team',
        label: 'Mi equipo',
        icon: Users,
        show: Boolean(business?.businessType !== 'EMPRESA_RIDERS' && canViewUsers),
      },
      {
        to: '/settings',
        label: 'Configuración',
        icon: Gear,
        show: Boolean(canViewSettingsMenu),
      },
    ].filter((i) => i.show);
  }, [
    user,
    isPreventista,
    isCajero,
    isVendedor,
    isPosActive,
    isDeliveryActive,
    hasCarteraCobro,
    webAdminEnabled,
    webBillingEnabled,
    canCobrar,
    isRestaurant,
    canSeePreventaEntregas,
    canSeeTransfers,
    pendingTransfersCount,
    business?.businessType,
  ]);

  // Navegación ordenada del Encargado / Superadmin: accesos directos + grupos desplegables
  const managerDirectTopItems: NavItem[] = useMemo(
    () =>
      [
        {
          to: '/pos/dashboard',
          label: 'Resumen',
          icon: Storefront,
          show: Boolean(
            isPosActive &&
              webAdminEnabled &&
              isPosManager &&
              hasModuleAccess(user, 'reports', 'VIEW', true),
          ),
        },
        {
          to: '/pos/cobrar',
          label: 'Punto de venta',
          icon: ShoppingCartSimple,
          show: Boolean(
            isPosActive &&
              webBillingEnabled &&
              canCobrar &&
              isPosManager &&
              hasModuleAccess(user, 'pos', 'VIEW', true),
          ),
        },
        {
          to: '/pos/tables',
          label: 'Salón',
          icon: ForkKnife,
          show: Boolean(
            isPosActive &&
              webAdminEnabled &&
              isRestaurant &&
              isPosManager &&
              hasModuleAccess(user, 'pos', 'VIEW', true),
          ),
        },
        {
          to: '/pos/cash-registers',
          label: 'Caja y turnos',
          icon: CashRegister,
          show: Boolean(
            isPosActive &&
              webAdminEnabled &&
              isPosManager &&
              hasModuleAccess(user, 'cash_register', 'VIEW', true),
          ),
        },
      ].filter((i) => i.show),
    [user, isPosActive, webAdminEnabled, webBillingEnabled, canCobrar, isRestaurant, isPosManager],
  );

  const managerModuleItems: NavItem[] = useMemo(
    () =>
      [
        {
          to: '/preventa/clientes',
          activePrefix: '/preventa',
          label: 'Preventa',
          icon: MapPinLine,
          show: Boolean(canSeePreventa && isPosManager),
        },
        {
          to: '/finances',
          label: 'Finanzas',
          icon: HandCoins,
          show: Boolean(
            hasCarteraCobro &&
              isPosManager &&
              hasModuleAccess(user, 'expenses_finances', 'VIEW', true),
          ),
        },
      ].filter((i) => i.show),
    [user, canSeePreventa, hasCarteraCobro, isPosManager],
  );

  const managerGroups: NavGroup[] = useMemo(() => {
    if (!isPosManager) return [];
    const canViewPos = hasModuleAccess(user, 'pos', 'VIEW', true);
    const canViewCustomers = hasModuleAccess(user, 'customers_credit', 'VIEW', true);
    const canViewCatalog = hasModuleAccess(user, 'catalog', 'VIEW', true);
    const canViewInventory = hasModuleAccess(user, 'inventory', 'VIEW', true);
    const canViewPurchases = hasModuleAccess(user, 'purchases', 'VIEW', true);
    const canViewReports = hasModuleAccess(user, 'reports', 'VIEW', true);
    const canViewUsers = hasModuleAccess(user, 'users', 'VIEW', true);
    const canViewSettings = hasModuleAccess(user, 'settings', 'VIEW', true);

    const groups: NavGroup[] = [
      {
        id: 'ventas',
        label: 'Ventas',
        icon: Receipt,
        items: [
          {
            to: '/pos/sales',
            label: 'Historial de ventas',
            icon: Receipt,
            show: Boolean(isPosActive && webAdminEnabled && canViewPos),
          },
          {
            to: '/pos/quotes',
            label: 'Proformas',
            icon: FileText,
            show: Boolean(isPosActive && webAdminEnabled && canViewPos),
          },
          {
            to: '/customers',
            label: 'Clientes',
            icon: Users,
            show: Boolean(
              (isPosActive || isDeliveryActive || hasCarteraCobro) && canViewCustomers,
            ),
            end: true,
          },
        ],
      },
      {
        id: 'inventario',
        label: 'Inventario',
        icon: Package,
        items: [
          {
            to: '/pos/inventory',
            label: 'Catálogo',
            icon: Package,
            show: Boolean(
              isPosActive && webAdminEnabled && (canViewCatalog || canViewInventory),
            ),
          },
          {
            to: '/pos/purchases',
            label: 'Compras',
            icon: Truck,
            show: Boolean(isPosActive && webAdminEnabled && canViewPurchases),
          },
          {
            to: '/pos/transfers',
            label: 'Traslados',
            icon: ArrowsLeftRight,
            show: Boolean(isPosActive && webAdminEnabled && canSeeTransfers && canViewInventory),
            badge: pendingTransfersCount > 0 ? pendingTransfersCount : undefined,
          },
          {
            to: '/pos/promotions',
            label: 'Promociones',
            icon: Tag,
            show: Boolean(isPosActive && webAdminEnabled && canViewCatalog),
          },
          {
            to: '/pos/labels',
            label: 'Imprimir etiquetas',
            icon: Barcode,
            show: Boolean(isPosActive && webAdminEnabled && canViewCatalog),
          },
        ],
      },
      {
        id: 'delivery',
        label: 'Delivery',
        icon: Motorcycle,
        items: [
          {
            to: '/dashboard',
            label: 'Dashboard Delivery',
            icon: Package,
            show: Boolean(isDeliveryActive),
          },
          {
            to: '/orders',
            label: 'Pedidos',
            icon: ListChecks,
            show: Boolean(isDeliveryActive),
            end: true,
          },
          {
            to: '/orders/new',
            label: 'Nuevo pedido',
            icon: Plus,
            show: Boolean(isDeliveryActive),
          },
          {
            to: '/clients',
            label: 'Afiliados',
            icon: Buildings,
            show: Boolean(isDeliveryActive && business?.businessType === 'EMPRESA_RIDERS'),
          },
          {
            to: '/staff',
            label: 'Repartidores',
            icon: Motorcycle,
            show: Boolean(isDeliveryActive),
          },
          {
            to: '/invites',
            label: 'Invitaciones',
            icon: LinkIcon,
            show: Boolean(isDeliveryActive && business?.businessType === 'EMPRESA_RIDERS'),
          },
          {
            to: '/commissions',
            label: 'Comisiones',
            icon: Coins,
            show: Boolean(isDeliveryActive && business?.businessType === 'EMPRESA_RIDERS'),
          },
        ],
      },
      {
        id: 'analisis',
        label: 'Reportes',
        icon: ChartBar,
        items: [
          {
            to: '/pos/reports',
            label: 'Reportes',
            icon: ChartBar,
            show: Boolean((isPosActive || isDeliveryActive) && canViewReports),
          },
          {
            to: '/pos/analytics',
            label: 'Más vendidos',
            icon: TrendUp,
            show: Boolean(isPosActive && webAdminEnabled && canViewReports),
          },
        ],
      },
      {
        id: 'negocio',
        label: 'Negocio',
        icon: Gear,
        items: [
          {
            to: '/team',
            label: 'Mi equipo',
            icon: Users,
            show: Boolean(business?.businessType !== 'EMPRESA_RIDERS' && canViewUsers),
          },
          {
            to: '/settings',
            label: 'Configuración',
            icon: Gear,
            show: Boolean(canViewSettings),
          },
        ],
      },
    ];

    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.show) }))
      .filter((g) => g.items.length > 0);
  }, [
    user,
    isPosManager,
    isPosActive,
    webAdminEnabled,
    isDeliveryActive,
    hasCarteraCobro,
    business?.businessType,
    canSeeTransfers,
    pendingTransfersCount,
  ]);

  // Abrir automáticamente el grupo que contiene la ruta activa
  useEffect(() => {
    const activeGroup = managerGroups.find((g) => g.items.some((item) => isItemActive(item)));
    if (activeGroup && !openGroups[activeGroup.id]) {
      setOpenGroups((prev) => {
        const next = { ...prev, [activeGroup.id]: true };
        try {
          localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  }, [location.pathname, managerGroups]);

  const toggleGroup = (groupId: string, collapsed: boolean) => {
    if (collapsed) {
      onToggleCollapse();
      setOpenGroups((prev) => {
        const next = { ...prev, [groupId]: true };
        try {
          localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
      return;
    }

    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const getNavLinkClass = (isActive: boolean, collapsed: boolean) =>
    `flex items-center ${
      collapsed ? 'justify-center px-2' : 'gap-3 px-3'
    } py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors ${
      isActive
        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
        : 'text-nx-ink-2 hover:bg-nx-surface-2 hover:text-nx-ink'
    }`;

  const getSubNavLinkClass = (isActive: boolean) =>
    `flex items-center gap-2.5 pl-3 pr-2.5 py-2 min-h-[38px] rounded-lg text-xs font-medium transition-colors ${
      isActive
        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink shadow-xs'
        : 'text-nx-ink-2 hover:bg-nx-surface-2 hover:text-nx-ink'
    }`;

  const renderFlatItem = (item: NavItem, collapsed: boolean, onItemClick?: () => void) => {
    const Icon = item.icon;
    const active = isItemActive(item);
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={onItemClick}
        className={getNavLinkClass(active, collapsed)}
        title={item.label}
      >
        <Icon size={19} weight={active ? 'bold' : 'regular'} className="shrink-0" />
        {!collapsed && <span className="truncate">{item.label}</span>}
      </NavLink>
    );
  };

  const renderGroup = (group: NavGroup, collapsed: boolean, onItemClick?: () => void) => {
    // Si solo queda 1 ítem visible en el grupo, mostrarlo directo sin acordeón
    if (group.items.length === 1) {
      return renderFlatItem(group.items[0], collapsed, onItemClick);
    }

    const Icon = group.icon;
    const hasActiveChild = group.items.some((item) => isItemActive(item));
    const isOpen = Boolean(openGroups[group.id]);
    const groupBadgeTotal = group.items.reduce(
      (sum, item) => sum + (item.badge && item.badge > 0 ? item.badge : 0),
      0,
    );

    return (
      <div key={group.id} className="space-y-0.5">
        <button
          type="button"
          onClick={() => toggleGroup(group.id, collapsed)}
          aria-expanded={!collapsed && isOpen}
          title={group.label}
          className={`relative w-full flex items-center ${
            collapsed ? 'justify-center px-2' : 'justify-between px-3'
          } py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            hasActiveChild && (collapsed || !isOpen)
              ? 'bg-nx-surface-2 text-nx-ink font-semibold'
              : 'text-nx-ink-2 hover:bg-nx-surface-2 hover:text-nx-ink'
          }`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Icon
              size={19}
              weight={hasActiveChild ? 'bold' : 'regular'}
              className="shrink-0"
            />
            {!collapsed && <span className="truncate">{group.label}</span>}
          </span>
          {!collapsed && (
            <span className="flex items-center gap-1.5 shrink-0">
              {!isOpen && groupBadgeTotal > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-xs font-bold leading-none">
                  {groupBadgeTotal}
                </span>
              )}
              <CaretDown
                size={14}
                weight="bold"
                className={`text-nx-ink-3 shrink-0 transition-transform duration-150 ${
                  isOpen ? 'rotate-180 text-nx-ink-2' : ''
                }`}
              />
            </span>
          )}
          {collapsed && groupBadgeTotal > 0 && (
            <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />
          )}
        </button>

        {!collapsed && isOpen && (
          <div className="ml-4 pl-2.5 border-l border-nx-border space-y-0.5 py-0.5">
            {group.items.map((item) => {
              const SubIcon = item.icon;
              const active = isItemActive(item);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={onItemClick}
                  className={getSubNavLinkClass(active)}
                  title={item.label}
                >
                  <SubIcon size={16} weight={active ? 'bold' : 'regular'} className="shrink-0" />
                  <span className="truncate flex-1">{item.label}</span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold leading-none shrink-0 ${
                        active
                          ? 'bg-amber-400 text-gray-950'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const cobrosNavItems: NavItem[] = useMemo(() => {
    if (!isCobrosOnly) return [];
    return [
      {
        to: '/cobros',
        label: 'Inicio',
        icon: House,
        show: true,
        end: true,
      },
      {
        to: '/cobros/configuracion',
        label: 'Configuración',
        icon: Gear,
        show: true,
      },
      {
        to: '/team',
        label: 'Mi equipo',
        icon: Users,
        show: Boolean(isPosManager && !isCajero && business?.businessType !== 'EMPRESA_RIDERS'),
      },
    ].filter((i) => i.show);
  }, [isCobrosOnly, isPosManager, isCajero, business?.businessType]);

  const renderNavList = (collapsed: boolean, onItemClick?: () => void) => {
    if (isCobrosOnly) {
      return (
        <div className="py-2 px-2 space-y-1">
          {cobrosNavItems.map((item) => renderFlatItem(item, collapsed, onItemClick))}
        </div>
      );
    }

    if (!isPosManager || isPreventista || isCajero || isVendedor) {
      return (
        <div className="py-2 px-2 space-y-1">
          {flatOperationalItems.map((item) => renderFlatItem(item, collapsed, onItemClick))}
        </div>
      );
    }

    const coreGroups = managerGroups.filter(
      (g) => g.id === 'ventas' || g.id === 'inventario' || g.id === 'delivery',
    );
    const adminGroups = managerGroups.filter((g) => g.id === 'analisis' || g.id === 'negocio');

    return (
      <div className="py-2 px-2 space-y-1">
        {/* Accesos principales del día */}
        {managerDirectTopItems.map((item) => renderFlatItem(item, collapsed, onItemClick))}

        {/* Grupos operativos (Ventas, Inventario, Delivery) */}
        {coreGroups.length > 0 && (
          <>
            {managerDirectTopItems.length > 0 && <div className="my-1.5 border-t border-nx-border" />}
            {coreGroups.map((g) => renderGroup(g, collapsed, onItemClick))}
          </>
        )}

        {/* Módulos activos (Preventa, Finanzas) */}
        {managerModuleItems.length > 0 && (
          <>
            <div className="my-1.5 border-t border-nx-border" />
            {managerModuleItems.map((item) => renderFlatItem(item, collapsed, onItemClick))}
          </>
        )}

        {/* Reportes y Negocio */}
        {adminGroups.length > 0 && (
          <>
            <div className="my-1.5 border-t border-nx-border" />
            {adminGroups.map((g) => renderGroup(g, collapsed, onItemClick))}
          </>
        )}
      </div>
    );
  };

  return (
    <>
      {/* 1. VERSIÓN ESCRITORIO (lg:flex) */}
      <aside
        className={`hidden lg:flex flex-col justify-between bg-nx-surface border-r border-nx-border select-none h-full transition-all duration-200 shrink-0 ${
          isCollapsed ? 'w-16' : 'w-52 xl:w-56'
        }`}
      >
        <div className="flex-1 overflow-y-auto">{renderNavList(isCollapsed)}</div>

        {/* Sección inferior: Botón Colapsar y Cerrar Sesión */}
        <div className="p-2 border-t border-nx-border space-y-1 shrink-0">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`w-full flex items-center ${
              isCollapsed ? 'justify-center px-2' : 'space-x-3 px-3'
            } py-2 min-h-[40px] rounded-lg text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 hover:text-nx-ink transition-colors cursor-pointer`}
            title={isCollapsed ? 'Expandir menú lateral' : 'Colapsar menú lateral'}
          >
            {isCollapsed ? (
              <CaretRight size={18} weight="bold" />
            ) : (
              <>
                <CaretLeft size={18} weight="bold" />
                <span>Colapsar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className={`w-full flex items-center ${
              isCollapsed ? 'justify-center px-2' : 'space-x-3 px-3'
            } py-2 min-h-[40px] rounded-lg text-xs font-medium text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors cursor-pointer`}
            title="Cerrar sesión"
          >
            <SignOut size={19} weight="regular" className="shrink-0" />
            {!isCollapsed && <span>Cerrar sesión</span>}
          </button>
        </div>
      </aside>

      {/* 2. VERSIÓN CELULAR (Cajón deslizante / Drawer) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden backdrop-blur-xs transition-opacity"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-nx-surface flex flex-col justify-between transform transition-transform duration-200 ease-in-out lg:hidden select-none ${
          mobileOpen
            ? 'translate-x-0 shadow-2xl'
            : '-translate-x-full shadow-none pointer-events-none'
        }`}
      >
        {/* Cabecera del drawer móvil */}
        <div className="px-4 py-3.5 border-b border-nx-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center shrink-0">
              <Storefront size={16} weight="regular" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-xs text-nx-ink truncate">
                {businessName || (isCobrosOnly ? 'NEXOL Cobros' : 'NEXOL POS')}
              </div>
              <div className="text-xs text-nx-ink-2 font-normal">
                {roleLabel || user?.role || 'Usuario'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors"
            aria-label="Cerrar menú"
          >
            <X size={18} />
          </button>
        </div>

        {/* Lista de navegación móvil (siempre expandida) */}
        <div className="flex-1 overflow-y-auto">{renderNavList(false, onCloseMobile)}</div>

        {/* Pie del drawer móvil */}
        <div className="p-3 border-t border-nx-border space-y-2.5 shrink-0">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-nx-ink-2 px-1">Apariencia</p>
            <ThemeSelector
              value={theme}
              onChange={setTheme}
              className="w-full [&>button]:flex-1 [&>button]:px-1.5 [&>button]:gap-1"
            />
          </div>
          {onOpenChangePassword && (
            <button
              type="button"
              data-testid="mobile-menu-change-password-btn"
              onClick={() => {
                onCloseMobile();
                onOpenChangePassword();
              }}
              className="w-full flex items-center space-x-3 px-3 py-2 min-h-[44px] rounded-lg text-xs font-medium text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
            >
              <Key size={20} weight="regular" className="text-nx-ink-2 shrink-0" />
              <span>Cambiar mi contraseña</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLogout();
            }}
            className="w-full flex items-center space-x-3 px-3 py-2 min-h-[44px] rounded-lg text-xs font-medium text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors"
          >
            <SignOut size={20} weight="regular" className="shrink-0" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>
    </>
  );
};
