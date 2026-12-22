import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  MagnifyingGlass,
  CreditCard,
  DotsThreeVertical,
  Trash,
  Desktop,
  Users,
  ArrowsDownUp,
  CaretUp,
  CaretDown,
  WhatsappLogo,
  WarningCircle,
  ArrowClockwise,
  X,
} from '@phosphor-icons/react';
import { TopBar } from '../components/layout/TopBar';
import { DataTable, Column } from '../components/ui/DataTable';
import { Badge } from '../components/ui/Badge';
import { BusinessCardMobile } from '../components/ui/BusinessCardMobile';
import {
  useBusinessesEnriched,
  useBusinessesHealth,
  useToggleBusiness,
  BusinessItem,
  BusinessHealthItem,
} from '../hooks/useBusinesses';
import { useBusinessesSummary } from '../hooks/useSuperAdminSummary';

import { DeactivateBusinessModal } from '../components/modals/DeactivateBusinessModal';
import { BusinessCredentialsModal } from '../components/modals/BusinessCredentialsModal';
import {
  CreateBusinessWizardModal,
  type CreatedBusinessSummary,
} from '../components/modals/CreateBusinessWizardModal';
import { DeleteBusinessModal } from '../components/modals/DeleteBusinessModal';
import { RegisterMembershipModal } from '../components/modals/RegisterMembershipModal';
import { formatDueText, getMembershipPillInfo } from '../utils/membershipDates';
import { formatDateShort, formatCurrency } from '../utils/format';
import {
  findHighestDesktopVersion,
  formatManaguaFullDateTime,
  formatManaguaRelativeTime,
  getBusinessHealthStatusMeta,
  isDesktopVersionOutdated,
} from '../utils/businessHealth';

type TabKey =
  | 'clientes'
  | 'demos'
  | 'productos_en_prueba'
  | 'por_vencer'
  | 'en_gracia'
  | 'vencido'
  | 'inactivo'
  | 'all';

type QuickHealthFilter =
  | 'online_today'
  | 'inactive_7d'
  | 'offline_issues'
  | 'ai_errors'
  | 'outdated_version';

const HEALTH_DEPENDENT_FILTERS: QuickHealthFilter[] = [
  'online_today',
  'inactive_7d',
  'offline_issues',
  'ai_errors',
];

const VALID_TABS: TabKey[] = [
  'clientes',
  'demos',
  'productos_en_prueba',
  'por_vencer',
  'en_gracia',
  'vencido',
  'inactivo',
  'all',
];

function cleanWhatsappDigits(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 8) return null;
  return digits.length === 8 ? `505${digits}` : digits;
}

const ManaguaTimestamp = ({
  label,
  isoDate,
}: {
  label: string;
  isoDate: string | null | undefined;
}) => {
  const [showFull, setShowFull] = useState(false);

  if (!isoDate) {
    return (
      <div className="flex items-baseline gap-1 text-xs leading-snug">
        <span className="text-nx-ink-3 shrink-0">{label}:</span>
        <span className="text-nx-ink-3 font-medium">—</span>
      </div>
    );
  }

  const relative = formatManaguaRelativeTime(isoDate);
  const full = formatManaguaFullDateTime(isoDate);

  return (
    <div className="space-y-0.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-baseline gap-1 text-xs leading-snug">
        <span className="text-nx-ink-3 shrink-0">{label}:</span>
        <button
          type="button"
          onClick={() => setShowFull((prev) => !prev)}
          title={full}
          className="text-nx-ink font-medium hover:underline decoration-dotted underline-offset-2 text-left whitespace-nowrap cursor-pointer"
        >
          {relative}
        </button>
      </div>
      {showFull && <p className="text-xs text-nx-ink-3 leading-tight">{full}</p>}
    </div>
  );
};

const RowMenu = ({
  row,
  onToggle,
  onDelete,
}: {
  row: BusinessItem;
  onToggle: (row: BusinessItem) => void;
  onDelete: (row: BusinessItem) => void;
}) => {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos]);

  const handleOpen = (e: MouseEvent<HTMLButtonElement>) => {
    if (pos) {
      setPos(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 92;
    const openUp = window.innerHeight - rect.bottom < menuHeight + 12;
    setPos({
      top: openUp ? rect.top - menuHeight - 4 : rect.bottom + 4,
      right: window.innerWidth - rect.right,
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="w-8 h-8 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 flex items-center justify-center transition-colors cursor-pointer"
        title="Más opciones"
        aria-label="Más opciones"
      >
        <DotsThreeVertical size={16} weight="bold" />
      </button>

      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div
            style={{ top: pos.top, right: pos.right }}
            className="fixed w-52 rounded-xl bg-nx-surface shadow-lg border border-nx-border py-1.5 z-50 text-left"
          >
            <button
              type="button"
              onClick={() => {
                setPos(null);
                onToggle(row);
              }}
              className="w-full text-left px-3 py-2 text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 flex items-center gap-2 cursor-pointer"
            >
              {row.isActive ? 'Desactivar negocio' : 'Activar negocio'}
            </button>
            <div className="my-1 border-t border-nx-border" />
            <button
              type="button"
              onClick={() => {
                setPos(null);
                onDelete(row);
              }}
              className="w-full text-left px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 flex items-center gap-2 cursor-pointer"
            >
              <Trash size={14} />
              <span>Eliminar definitivamente</span>
            </button>
          </div>
        </>
      )}
    </>
  );
};

export const BusinessesPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTabParam = (searchParams.get('tab') || '').toLowerCase() as TabKey;
  const hasProductTrialParam = (searchParams.get('hasProductTrial') || '').toLowerCase() === 'true';
  const activeTab: TabKey = VALID_TABS.includes(initialTabParam)
    ? initialTabParam
    : hasProductTrialParam
    ? 'productos_en_prueba'
    : 'clientes';

  const setActiveTab = (next: TabKey) => {
    const params = new URLSearchParams(searchParams);
    params.delete('hasProductTrial');
    if (next === 'clientes') {
      params.delete('tab');
    } else {
      params.set('tab', next);
    }
    setSearchParams(params, { replace: true });
  };

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'due_date' | 'monthly_amount' | 'last_sale_at'>('due_date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [activeQuickFilters, setActiveQuickFilters] = useState<QuickHealthFilter[]>([]);

  const queryParams = {
    accountType:
      activeTab === 'clientes'
        ? 'CLIENTE'
        : activeTab === 'demos'
        ? 'DEMO'
        : undefined,
    status:
      activeTab === 'productos_en_prueba' ||
      activeTab === 'por_vencer' ||
      activeTab === 'en_gracia' ||
      activeTab === 'vencido' ||
      activeTab === 'inactivo'
        ? activeTab
        : undefined,
    search: searchTerm.trim() ? searchTerm.trim() : undefined,
    sortBy,
    order: sortOrder,
  };

  const { data: summary, isLoading: loadingSummary } = useBusinessesSummary();
  const {
    data: response,
    isLoading,
    isError: isBusinessesError,
    refetch: refetchBusinesses,
  } = useBusinessesEnriched(queryParams);
  const {
    data: healthData,
    isLoading: loadingHealth,
    isError: isHealthError,
    isFetching: fetchingHealth,
    refetch: refetchHealth,
  } = useBusinessesHealth();

  // 383c ajuste #5: si falla un refresco, no mostrar datos viejos de "En línea ahora"
  const healthFailed = isHealthError;
  const effectiveHealth = healthFailed ? undefined : healthData;

  // 383c ajuste #6: si health falla, limpiar filtros que dependen de él para no dejar la lista vacía
  useEffect(() => {
    if (!healthFailed) return;
    setActiveQuickFilters((prev) => {
      const next = prev.filter((f) => !HEALTH_DEPENDENT_FILTERS.includes(f));
      return next.length === prev.length ? prev : next;
    });
  }, [healthFailed]);

  const businesses = response?.data || [];
  const counters = response?.counters || {
    all: 0,
    clientes: 0,
    demos: 0,
    internos: 0,
    activo: 0,
    por_vencer: 0,
    en_gracia: 0,
    vencido: 0,
    prueba: 0,
    productos_en_prueba: 0,
    inactivo: 0,
  };

  const healthMap = useMemo(() => {
    const map = new Map<string, BusinessHealthItem>();
    if (effectiveHealth?.businesses) {
      for (const h of effectiveHealth.businesses) {
        map.set(h.businessId, h);
      }
    }
    return map;
  }, [effectiveHealth]);

  // 383c ajuste #4: versión más alta calculada solo con cuentas CLIENTE y DEMO (excluye INTERNO)
  const highestDesktopVersion = useMemo(() => {
    const source: Array<{ desktopVersion?: string | null; accountType?: string | null }> =
      effectiveHealth?.businesses && effectiveHealth.businesses.length > 0
        ? effectiveHealth.businesses
        : businesses;
    return findHighestDesktopVersion(source);
  }, [effectiveHealth, businesses]);

  const matchesQuickFilter = (row: BusinessItem, filter: QuickHealthFilter): boolean => {
    const acct = row.accountType || 'CLIENTE';
    const health = healthMap.get(row.id);

    switch (filter) {
      case 'online_today':
        return Boolean(
          health && (health.status === 'ACTIVE_NOW' || health.status === 'ACTIVE_TODAY'),
        );
      case 'inactive_7d':
        if (acct === 'DEMO' || acct === 'INTERNO') return false;
        return Boolean(
          health && health.status === 'INACTIVE' && Number(health.daysInactive ?? 0) >= 7,
        );
      case 'offline_issues':
        return Boolean(health && health.offlineIssuesCount > 0);
      case 'ai_errors':
        return Boolean(health && health.aiErrors24h > 0);
      case 'outdated_version': {
        const ver = health?.desktopVersion ?? row.desktopVersion ?? null;
        return isDesktopVersionOutdated(ver, highestDesktopVersion, acct);
      }
      default:
        return true;
    }
  };

  const quickFilterCounts = useMemo(() => {
    const counts: Record<QuickHealthFilter, number> = {
      online_today: 0,
      inactive_7d: 0,
      offline_issues: 0,
      ai_errors: 0,
      outdated_version: 0,
    };
    for (const row of businesses) {
      if (matchesQuickFilter(row, 'online_today')) counts.online_today += 1;
      if (matchesQuickFilter(row, 'inactive_7d')) counts.inactive_7d += 1;
      if (matchesQuickFilter(row, 'offline_issues')) counts.offline_issues += 1;
      if (matchesQuickFilter(row, 'ai_errors')) counts.ai_errors += 1;
      if (matchesQuickFilter(row, 'outdated_version')) counts.outdated_version += 1;
    }
    return counts;
  }, [businesses, healthMap, highestDesktopVersion]);

  const filteredBusinesses = useMemo(() => {
    if (activeQuickFilters.length === 0) return businesses;
    return businesses.filter((row) =>
      activeQuickFilters.every((filter) => matchesQuickFilter(row, filter)),
    );
  }, [businesses, activeQuickFilters, healthMap, highestDesktopVersion]);

  const toggleQuickFilter = (filter: QuickHealthFilter) => {
    if (healthFailed && HEALTH_DEPENDENT_FILTERS.includes(filter)) return;
    setActiveQuickFilters((prev) =>
      prev.includes(filter) ? prev.filter((f) => f !== filter) : [...prev, filter],
    );
  };

  const toggleMutation = useToggleBusiness();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [wizardInitialOrgId, setWizardInitialOrgId] = useState<string | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<{ id: string; name: string } | null>(null);

  const [createdCredentials, setCreatedCredentials] = useState<CreatedBusinessSummary | null>(null);

  const [deactivatingBusiness, setDeactivatingBusiness] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const [deletingBusiness, setDeletingBusiness] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const handleToggleClick = (row: BusinessItem) => {
    if (row.isActive) {
      setDeactivatingBusiness({ id: row.id, name: row.name });
    } else {
      toggleMutation.mutate(row.id);
    }
  };

  const handleSort = (field: 'due_date' | 'monthly_amount' | 'last_sale_at') => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder(field === 'due_date' ? 'asc' : 'desc');
    }
  };

  const renderSortIndicator = (field: 'due_date' | 'monthly_amount' | 'last_sale_at') => {
    if (sortBy !== field) {
      return <ArrowsDownUp size={12} className="text-nx-ink-3 opacity-60" />;
    }
    return sortOrder === 'asc' ? (
      <CaretUp size={12} className="text-nx-ink font-bold" />
    ) : (
      <CaretDown size={12} className="text-nx-ink font-bold" />
    );
  };

  const totalRegistered = counters.all;
  const clientesCount = summary?.counts.clientes ?? counters.clientes ?? 0;
  const demosCount = summary?.counts.demos ?? counters.demos ?? 0;
  const internosCount = summary?.counts.internos ?? counters.internos ?? 0;

  const subtitleText =
    internosCount > 0
      ? `${totalRegistered} ${totalRegistered === 1 ? 'registrado' : 'registrados'}: ${clientesCount} ${clientesCount === 1 ? 'cliente' : 'clientes'}, ${demosCount} ${demosCount === 1 ? 'demo' : 'demos'} y ${internosCount} ${internosCount === 1 ? 'interno' : 'internos'}`
      : `${totalRegistered} ${totalRegistered === 1 ? 'registrado' : 'registrados'}: ${clientesCount} ${clientesCount === 1 ? 'cliente' : 'clientes'} y ${demosCount} ${demosCount === 1 ? 'demo' : 'demos'}`;

  const enGraciaCount = summary?.counts.enGracia ?? counters.en_gracia;
  const vencidosCount = summary?.counts.vencidos ?? counters.vencido;
  const atRiskTotal = enGraciaCount + vencidosCount;

  const columns: Column<BusinessItem>[] = [
    {
      header: 'Negocio',
      className: '!px-2 xl:!px-2.5',
      accessor: (row) => {
        const acct = row.accountType || 'CLIENTE';
        const isDemoOrInterno = acct === 'DEMO' || acct === 'INTERNO';
        const rubroLabel =
          row.industry?.name ||
          (row.businessType === 'EMPRESA_RIDERS'
            ? 'Riders'
            : row.type || (row.posVertical ? row.posVertical.toLowerCase() : 'Comercio'));

        const cName = row.contactName || row.contact?.name || null;
        const cPhone =
          row.contactPhone ||
          row.contact?.phone ||
          row.contactWhatsapp ||
          row.contact?.whatsapp ||
          null;
        const waDigits = cleanWhatsappDigits(row.contactWhatsapp || row.contact?.whatsapp || cPhone);
        const hasContact = Boolean(cName || cPhone);

        const health = healthMap.get(row.id);
        const healthMeta = health
          ? getBusinessHealthStatusMeta(health.status, health.daysInactive, acct)
          : null;

        return (
          <div className="flex items-start gap-2 min-w-0 max-w-[228px]">
            <div className="w-8 h-8 rounded-xl bg-nx-surface-2 border border-nx-border flex items-center justify-center font-semibold text-nx-ink-2 text-xs shrink-0 overflow-hidden mt-0.5">
              {row.logoUrl ? (
                <img src={row.logoUrl} alt={row.name} className="w-full h-full object-cover" />
              ) : (
                row.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/businesses/${row.id}`);
                  }}
                  className="font-semibold text-nx-ink truncate text-sm leading-tight hover:text-nx-ink transition-colors cursor-pointer max-w-[165px]"
                  title={row.name}
                >
                  {row.name}
                </p>
                {isDemoOrInterno && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-nx-border-strong/80 text-nx-ink-2 border border-nx-border-strong">
                    {acct === 'INTERNO' ? 'Interno' : 'Demo'}
                  </span>
                )}
              </div>

              {/* Semáforo de salud y etiquetas de alerta (383c) */}
              {(healthMeta ||
                (health &&
                  (health.offlineIssuesCount > 0 ||
                    health.aiErrors24h > 0 ||
                    health.hasOpenShift))) && (
                <div
                  data-testid={`business-health-badges-${row.id}`}
                  className="flex flex-wrap items-center gap-1"
                >
                  {healthMeta && (
                    <Badge
                      variant={healthMeta.variant}
                      dot={healthMeta.dot}
                      size="sm"
                      className="whitespace-nowrap"
                    >
                      {healthMeta.label}
                    </Badge>
                  )}
                  {health && health.offlineIssuesCount > 0 && (
                    <Badge variant="warning" size="sm">
                      Problemas offline ({health.offlineIssuesCount})
                    </Badge>
                  )}
                  {health && health.aiErrors24h > 0 && (
                    <Badge variant="danger" size="sm">
                      Errores de IA ({health.aiErrors24h})
                    </Badge>
                  )}
                  {health?.hasOpenShift && (
                    <Badge variant="info" size="sm">
                      Caja abierta
                    </Badge>
                  )}
                </div>
              )}

              <p className="text-xs text-nx-ink-2 capitalize leading-tight">{rubroLabel}</p>

              {hasContact ? (
                <div
                  className="flex items-center gap-1.5 flex-wrap text-xs text-nx-ink-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="truncate max-w-[165px]">
                    {[cName, cPhone].filter(Boolean).join(' · ')}
                  </span>
                  {waDigits && (
                    <a
                      href={`https://wa.me/${waDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 font-medium hover:underline shrink-0"
                    >
                      <WhatsappLogo size={13} weight="fill" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              ) : (
                <div className="text-xs text-nx-ink-3" onClick={(e) => e.stopPropagation()}>
                  <span>Sin contacto · </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/businesses/${row.id}?tab=resumen&editContact=1`)}
                    className="text-nx-ink-2 hover:text-nx-ink font-medium underline underline-offset-2 cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: (
        <button
          type="button"
          onClick={() => handleSort('due_date')}
          className="flex items-center gap-1 hover:text-nx-ink font-semibold cursor-pointer select-none"
        >
          <span>Membresía</span>
          {renderSortIndicator('due_date')}
        </button>
      ),
      className: '!px-2 xl:!px-2.5',
      accessor: (row) => {
        const acct = row.accountType || 'CLIENTE';
        if (acct === 'DEMO' || acct === 'INTERNO') {
          return (
            <div className="space-y-0.5 min-w-[105px]">
              <Badge variant="neutral" size="sm">
                Sin vencimiento
              </Badge>
              <p className="text-xs text-nx-ink-2">No se cobra ni bloquea</p>
            </div>
          );
        }

        const pill = getMembershipPillInfo(row.membership_status, row.is_trial, row.isActive);
        const dueText = formatDueText(row.due_date, row.days_until_due);
        const isMaintenanceFree = row.coverage_source === 'MAINTENANCE_FREE';

        return (
          <div className="space-y-0.5 min-w-[105px]">
            <div className="flex items-center gap-1 flex-wrap">
              <Badge variant={pill.variant} dot size="sm">
                {pill.label}
              </Badge>
              {row.commercial_overdue && (
                <Badge variant="danger" dot size="sm">
                  Cuota vencida
                </Badge>
              )}
            </div>
            <p className="text-xs text-nx-ink-2 font-medium leading-tight">
              {isMaintenanceFree && row.maintenance_free_ends_at
                ? `Mantenimiento hasta ${formatDateShort(row.maintenance_free_ends_at)}`
                : dueText}
            </p>
          </div>
        );
      },
    },
    {
      header: (
        <button
          type="button"
          onClick={() => handleSort('monthly_amount')}
          className="flex items-center gap-1 hover:text-nx-ink font-semibold cursor-pointer select-none"
        >
          <span>Monto</span>
          {renderSortIndicator('monthly_amount')}
        </button>
      ),
      className: '!px-2.5 xl:!px-3',
      accessor: (row) => {
        const acct = row.accountType || 'CLIENTE';
        if (acct === 'DEMO' || acct === 'INTERNO') {
          return (
            <span className="text-xs font-medium text-nx-ink-2 whitespace-nowrap">Sin cobro</span>
          );
        }

        if (row.coverage_source === 'MAINTENANCE_FREE') {
          return (
            <div className="whitespace-nowrap">
              <span className="font-semibold text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/60">
                Incluido
              </span>
            </div>
          );
        }

        if (row.monthly_amount_nio != null && row.monthly_amount_nio > 0) {
          return (
            <div className="whitespace-nowrap">
              <span className="font-semibold text-xs text-nx-ink font-mono">
                {formatCurrency(row.monthly_amount_nio, 'NIO')}
              </span>
              <span className="text-xs text-nx-ink-2 font-normal"> / mes</span>
            </div>
          );
        }

        return (
          <div className="whitespace-nowrap">
            <span className="font-semibold text-xs text-nx-ink font-mono">
              ${Number(row.monthly_amount ?? 0).toFixed(2)}
            </span>
            <span className="text-xs text-nx-ink-2 font-normal"> / mes</span>
          </div>
        );
      },
    },
    {
      header: 'Productos',
      className: '!px-2.5 xl:!px-3',
      accessor: (row) => {
        const rawProducts =
          row.products && row.products.length > 0
            ? row.products
            : (row.productSubscriptions || []).map((s) => ({
                id: s.id || s.productType,
                type: s.productType,
                status: s.status,
                name: s.productType,
                fee: 0,
              }));

        const productsList = rawProducts.filter((p) => p.status === 'ACTIVE');

        return (
          <div className="space-y-1 max-w-[130px]">
            {productsList.length === 0 && !row.is_trial ? (
              <span className="text-xs text-nx-ink-3">Sin productos</span>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {productsList.map((p) => {
                  const displayName =
                    p.type === 'CARTERA_COBRO'
                      ? 'Finanzas'
                      : p.type === 'DELIVERY'
                      ? 'Delivery'
                      : p.type === 'PREVENTA'
                      ? 'Preventa'
                      : p.name || p.type;

                  return (
                    <span
                      key={p.id}
                      className="inline-flex items-center px-1.5 py-0.5 rounded-md text-xs font-medium bg-nx-surface-2 text-nx-ink-2 border border-nx-border whitespace-nowrap"
                    >
                      {displayName}
                    </span>
                  );
                })}

                {row.is_trial && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
                    Prueba
                  </span>
                )}

                {row.has_product_trial && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap">
                    En prueba
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 text-nx-ink-2 text-xs">
              <div className="flex items-center gap-1" title="Equipos activos / permitidos">
                <Desktop size={12} className="text-nx-ink-3 shrink-0" />
                <span className="font-semibold text-nx-ink font-mono">
                  {row.devices?.active ?? 0}
                </span>
                <span className="text-nx-ink-3 font-mono">/</span>
                <span className="text-nx-ink-2 font-mono">{row.devices?.allowed ?? '∞'}</span>
              </div>
              <div className="flex items-center gap-1" title="Usuarios activos / límite">
                <Users size={12} className="text-nx-ink-3 shrink-0" />
                <span className="font-semibold text-nx-ink font-mono">
                  {row.users?.active ?? 0}
                </span>
                <span className="text-nx-ink-3 font-mono">/</span>
                <span className="text-nx-ink-2 font-mono">{row.users?.limit ?? 6}</span>
              </div>
            </div>
          </div>
        );
      },
    },
    {
      header: (
        <button
          type="button"
          onClick={() => handleSort('last_sale_at')}
          className="flex items-center gap-1 hover:text-nx-ink font-semibold cursor-pointer select-none"
        >
          <span>Actividad y venta</span>
          {renderSortIndicator('last_sale_at')}
        </button>
      ),
      className: '!px-2 xl:!px-2.5',
      accessor: (row) => {
        const health = healthMap.get(row.id);
        const lastActivity = health?.lastActivityAt ?? row.lastActivityAt ?? row.last_seen_at ?? null;
        const lastSale = health?.lastSaleAt ?? row.last_sale_at ?? null;

        return (
          <div className="space-y-1 min-w-[155px]">
            <ManaguaTimestamp label="Última actividad" isoDate={lastActivity} />
            <ManaguaTimestamp label="Última venta" isoDate={lastSale} />
          </div>
        );
      },
    },
    {
      header: 'Versión del desktop',
      className: '!px-2 xl:!px-2.5',
      accessor: (row) => {
        const acct = row.accountType || 'CLIENTE';
        const health = healthMap.get(row.id);
        const version = health?.desktopVersion ?? row.desktopVersion ?? null;
        const outdated = isDesktopVersionOutdated(version, highestDesktopVersion, acct);

        return (
          <div className="space-y-1 whitespace-nowrap">
            <span className="font-mono text-xs font-medium text-nx-ink block">
              {version || '—'}
            </span>
            {outdated && (
              <Badge variant="neutral" size="sm">
                Versión vieja
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      header: '',
      className: 'text-right w-px !px-2 xl:!px-3',
      accessor: (row) => {
        const acct = row.accountType || 'CLIENTE';
        const isClient = acct === 'CLIENTE';

        return (
          <div
            className="flex items-center justify-end gap-1 whitespace-nowrap"
            onClick={(e) => e.stopPropagation()}
          >
            {isClient && (
              <button
                type="button"
                onClick={() => setPaymentTarget({ id: row.id, name: row.name })}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-nx-ink bg-nx-surface hover:bg-nx-surface-2 border border-nx-border-strong transition-colors whitespace-nowrap cursor-pointer"
                title="Registrar pago o renovar membresía"
              >
                <CreditCard size={13} weight="bold" className="shrink-0 text-nx-ink-2" />
                <span>Cobrar</span>
              </button>
            )}

            <RowMenu
              row={row}
              onToggle={handleToggleClick}
              onDelete={(r) => setDeletingBusiness({ id: r.id, name: r.name })}
            />
          </div>
        );
      },
    },
  ];

  const productTrialsCount =
    counters.productos_en_prueba ??
    summary?.counts?.productosEnPrueba ??
    summary?.product_trials?.activeCount ??
    0;

  const tabOptions: Array<{ id: TabKey; label: string; count: number }> = [
    { id: 'clientes', label: 'Clientes', count: clientesCount },
    { id: 'demos', label: 'Demos', count: demosCount },
    { id: 'productos_en_prueba', label: 'Productos en prueba', count: productTrialsCount },
    { id: 'por_vencer', label: 'Por vencer', count: counters.por_vencer },
    { id: 'en_gracia', label: 'En gracia', count: counters.en_gracia },
    { id: 'vencido', label: 'Vencidos', count: counters.vencido },
    { id: 'inactivo', label: 'Inactivos', count: counters.inactivo },
    { id: 'all', label: 'Todos', count: counters.all },
  ];

  const quickFilterOptions: Array<{
    id: QuickHealthFilter;
    label: string;
    dependsOnHealth: boolean;
  }> = [
    { id: 'online_today', label: 'En línea hoy', dependsOnHealth: true },
    { id: 'inactive_7d', label: 'Sin conexión 7 días o más', dependsOnHealth: true },
    { id: 'offline_issues', label: 'Con problemas offline', dependsOnHealth: true },
    { id: 'ai_errors', label: 'Con errores de IA', dependsOnHealth: true },
    { id: 'outdated_version', label: 'Versión vieja', dependsOnHealth: false },
  ];

  const healthSummary = effectiveHealth?.summary;

  return (
    <div className="min-h-screen bg-nx-surface-2/50">
      <TopBar
        title="Negocios"
        subtitle={subtitleText}
        actions={
          <button
            onClick={() => {
              setWizardInitialOrgId(null);
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 h-9 px-3.5 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 transition-colors cursor-pointer"
          >
            <Plus size={14} weight="bold" />
            <span>Nuevo negocio</span>
          </button>
        }
      />

      <div className="p-4 sm:p-5 lg:p-6 space-y-4 max-w-7xl mx-auto">
        {/* Cuatro números del resumen del 307a (solo clientes) */}
        <div className="bg-nx-surface rounded-xl border border-nx-border grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-nx-border">
          {/* 1. Ingreso mensual */}
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-[13px] font-medium text-nx-ink-2">Ingreso mensual</p>
            <p className="text-xl sm:text-2xl font-semibold text-nx-ink tracking-tight font-mono">
              {loadingSummary
                ? '—'
                : `$${Number(summary?.monthlyRevenueUsd ?? 0).toFixed(2)}`}
            </p>
            {summary && summary.maintenanceMonthlyNio > 0 && (
              <p className="text-xs text-nx-ink-2 font-mono">
                + {formatCurrency(summary.maintenanceMonthlyNio, 'NIO')} mantenimiento
              </p>
            )}
            <p className="text-[13px] text-nx-ink-2">Las demos no cuentan</p>
          </div>

          {/* 2. Clientes que pagan */}
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-[13px] font-medium text-nx-ink-2">Clientes que pagan</p>
            <p className="text-xl sm:text-2xl font-semibold text-nx-ink tracking-tight">
              {loadingSummary ? '—' : summary?.payingClientsCount ?? 0}
            </p>
            <p className="text-[13px] text-nx-ink-2">
              de {clientesCount}{' '}
              {clientesCount === 1 ? 'cliente activo o registrado' : 'clientes registrados'}
            </p>
          </div>

          {/* 3. Próximo cobro */}
          <div className="p-4 sm:p-5 space-y-1 min-w-0">
            <p className="text-[13px] font-medium text-nx-ink-2">Próximo cobro</p>
            {loadingSummary ? (
              <p className="text-xl font-semibold text-nx-ink-3">—</p>
            ) : summary?.nextCollection ? (
              <>
                <p className="text-base sm:text-lg font-semibold text-nx-ink truncate">
                  {formatDateShort(summary.nextCollection.dueDate)} ·{' '}
                  {summary.nextCollection.currency === 'NIO'
                    ? formatCurrency(summary.nextCollection.amount, 'NIO')
                    : `$${Number(summary.nextCollection.amount).toFixed(2)}`}
                </p>
                <p
                  onClick={() => navigate(`/businesses/${summary.nextCollection!.businessId}`)}
                  className="text-[13px] text-nx-ink-2 hover:text-nx-ink truncate cursor-pointer underline-offset-2 hover:underline"
                  title={summary.nextCollection.businessName}
                >
                  {summary.nextCollection.businessName}
                </p>
              </>
            ) : (
              <>
                <p className="text-base sm:text-lg font-semibold text-nx-ink">
                  Sin cobros próximos
                </p>
                <p className="text-[13px] text-nx-ink-2">No hay vencimientos programados</p>
              </>
            )}
          </div>

          {/* 4. En gracia o vencidos */}
          <div className="p-4 sm:p-5 space-y-1">
            <p className="text-[13px] font-medium text-nx-ink-2">En gracia o vencidos</p>
            <p
              className={`text-xl sm:text-2xl font-semibold tracking-tight ${
                atRiskTotal > 0 ? 'text-red-600 dark:text-red-400' : 'text-nx-ink'
              }`}
            >
              {loadingSummary ? '—' : atRiskTotal}
            </p>
            <p className="text-[13px] text-nx-ink-2">
              {enGraciaCount} en gracia · {vencidosCount} vencidos
            </p>
          </div>
        </div>

        {/* Buscador y pestañas */}
        <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
          <div className="relative w-full xl:w-96">
            <MagnifyingGlass
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nx-ink-3"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por negocio, contacto o teléfono"
              className="w-full h-10 pl-9 pr-3.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink placeholder:text-nx-ink-3 focus:outline-none focus:border-nx-ink transition-all"
            />
          </div>

          <div className="flex items-center gap-1 bg-nx-surface-2/80 p-1 rounded-xl border border-nx-border self-stretch xl:self-auto overflow-x-auto max-w-full">
            {tabOptions.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-nx-surface text-nx-ink shadow-2xs border border-nx-border'
                      : 'text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface/60'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-xs font-semibold ${
                      isActive
                        ? 'bg-nx-surface-2 text-nx-ink'
                        : 'bg-nx-border-strong/70 text-nx-ink-2'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Franja de salud, contadores de summary y filtros rápidos (383c) */}
        <div
          data-testid="businesses-health-bar"
          className="bg-nx-surface rounded-xl border border-nx-border p-3.5 space-y-2.5"
        >
          {healthFailed ? (
            <div
              data-testid="health-error-banner"
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200"
            >
              <div className="flex items-center gap-2 min-w-0">
                <WarningCircle size={15} weight="fill" className="shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="font-medium">No se pudo cargar el estado de actividad</span>
              </div>
              <button
                type="button"
                data-testid="health-retry-btn"
                onClick={() => refetchHealth()}
                disabled={fetchingHealth}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-nx-surface hover:bg-nx-surface-2 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-nx-ink transition-colors cursor-pointer disabled:opacity-50"
              >
                <ArrowClockwise size={13} className={fetchingHealth ? 'animate-spin' : ''} />
                <span>Reintentar</span>
              </button>
            </div>
          ) : loadingHealth && !healthSummary ? (
            <div className="text-xs text-nx-ink-3">Cargando estado de actividad...</div>
          ) : healthSummary ? (
            <div
              data-testid="health-summary-counters"
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs"
            >
              <span className="text-nx-ink-3 font-medium">
                Todos los negocios activos (incluye demos e internos)
              </span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-nx-ink-2">
                <span>
                  En línea hoy:{' '}
                  <strong className="text-nx-ink font-semibold">
                    {healthSummary.activeNow + healthSummary.activeToday} de {healthSummary.total}
                  </strong>
                </span>
                <span>
                  Sin uso todavía:{' '}
                  <strong className="text-nx-ink font-semibold">{healthSummary.neverUsed}</strong>
                </span>
                <span>
                  Con problemas:{' '}
                  <strong
                    className={`font-semibold ${
                      healthSummary.withIssues > 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-nx-ink'
                    }`}
                  >
                    {healthSummary.withIssues}
                  </strong>
                </span>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {quickFilterOptions.map((opt) => {
              const isSelected = activeQuickFilters.includes(opt.id);
              const isDisabled = opt.dependsOnHealth && (healthFailed || (loadingHealth && !effectiveHealth));
              const tabCount = quickFilterCounts[opt.id];

              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`quick-filter-${opt.id}`}
                  disabled={isDisabled}
                  onClick={() => toggleQuickFilter(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    isDisabled
                      ? 'bg-nx-surface-2/60 text-nx-ink-3 border-nx-border opacity-55 cursor-not-allowed'
                      : isSelected
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-btn-primary-bg cursor-pointer'
                      : 'bg-nx-surface-2/70 text-nx-ink-2 border-nx-border-strong hover:text-nx-ink hover:bg-nx-surface-2 cursor-pointer'
                  }`}
                >
                  <span>{opt.label}</span>
                  {!isDisabled && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                        isSelected
                          ? 'bg-white/20 text-nx-btn-primary-ink'
                          : 'bg-nx-surface text-nx-ink-2 border border-nx-border'
                      }`}
                    >
                      {tabCount}
                    </span>
                  )}
                </button>
              );
            })}

            {activeQuickFilters.length > 0 && (
              <button
                type="button"
                data-testid="quick-filters-clear-btn"
                onClick={() => setActiveQuickFilters([])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
              >
                <X size={13} />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>

        {/* Estado de error principal de la lista */}
        {isBusinessesError ? (
          <div
            data-testid="businesses-error-state"
            className="p-8 text-center bg-nx-surface rounded-xl border border-nx-border space-y-3"
          >
            <p className="text-sm font-semibold text-nx-ink">
              No se pudo cargar la lista de negocios
            </p>
            <p className="text-xs text-nx-ink-2">
              Verificá la conexión e intentá de nuevo.
            </p>
            <button
              type="button"
              onClick={() => refetchBusinesses()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold hover:opacity-90 transition-colors cursor-pointer"
            >
              <ArrowClockwise size={14} />
              <span>Reintentar</span>
            </button>
          </div>
        ) : (
          <>
            {/* Tabla en desktop */}
            <div className="hidden md:block">
              <DataTable
                columns={columns}
                data={filteredBusinesses}
                keyExtractor={(item) => item.id}
                onRowClick={(row) => navigate(`/businesses/${row.id}`)}
                rowClassName={(row) =>
                  row.accountType === 'DEMO' || row.accountType === 'INTERNO'
                    ? 'bg-nx-surface-2/90'
                    : ''
                }
                pageSize={15}
                isLoading={isLoading}
                emptyMessage="No se encontraron negocios para los filtros seleccionados"
              />
            </div>

            {/* Vista en móvil */}
            <div className="md:hidden space-y-3">
              {isLoading ? (
                <div className="p-8 text-center text-xs text-nx-ink-3 bg-nx-surface rounded-2xl border border-nx-border">
                  Cargando negocios...
                </div>
              ) : filteredBusinesses.length === 0 ? (
                <div className="p-8 text-center text-xs text-nx-ink-3 bg-nx-surface rounded-2xl border border-nx-border">
                  No se encontraron negocios para los filtros seleccionados
                </div>
              ) : (
                filteredBusinesses.map((business) => {
                  const health = healthMap.get(business.id) ?? null;
                  const version = health?.desktopVersion ?? business.desktopVersion ?? null;
                  const outdated = isDesktopVersionOutdated(
                    version,
                    highestDesktopVersion,
                    business.accountType,
                  );

                  return (
                    <BusinessCardMobile
                      key={business.id}
                      business={business}
                      health={health}
                      desktopVersion={version}
                      isOutdatedVersion={outdated}
                      onToggle={(b) => handleToggleClick(b)}
                      onDelete={(b) => setDeletingBusiness({ id: b.id, name: b.name })}
                      onRegisterPayment={
                        (business.accountType || 'CLIENTE') === 'CLIENTE'
                          ? (b) => setPaymentTarget({ id: b.id, name: b.name })
                          : undefined
                      }
                    />
                  );
                })
              )}
            </div>
          </>
        )}
      </div>

      {/* Modal Registrar pago */}
      {paymentTarget && (
        <RegisterMembershipModal
          isOpen={Boolean(paymentTarget)}
          onClose={() => setPaymentTarget(null)}
          businessId={paymentTarget.id}
          businessName={paymentTarget.name}
        />
      )}

      {/* Modal Nuevo negocio */}
      <CreateBusinessWizardModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setWizardInitialOrgId(null);
        }}
        initialOrganizationId={wizardInitialOrgId}
        onSuccess={(summaryData) => {
          setIsModalOpen(false);
          setWizardInitialOrgId(null);
          if (
            summaryData.email ||
            summaryData.organization ||
            (summaryData.warnings && summaryData.warnings.length > 0)
          ) {
            setCreatedCredentials(summaryData);
          }
        }}
      />

      {/* Credenciales tras creación */}
      {createdCredentials && (
        <BusinessCredentialsModal
          isOpen={true}
          onClose={() => setCreatedCredentials(null)}
          businessName={createdCredentials.businessName}
          email={createdCredentials.email}
          password={createdCredentials.password}
          organization={createdCredentials.organization}
          catalogSync={createdCredentials.catalogSync}
          warnings={createdCredentials.warnings}
          onAddAnotherBranch={(orgId) => {
            setCreatedCredentials(null);
            setWizardInitialOrgId(orgId);
            setIsModalOpen(true);
          }}
          onGoToOrganization={(orgId) => {
            setCreatedCredentials(null);
            navigate(`/organizations/${orgId}`);
          }}
        />
      )}

      {/* Modal Desactivar negocio */}
      {deactivatingBusiness && (
        <DeactivateBusinessModal
          isOpen={true}
          onClose={() => setDeactivatingBusiness(null)}
          businessId={deactivatingBusiness.id}
          businessName={deactivatingBusiness.name}
          onConfirm={(businessId) => {
            toggleMutation.mutate(businessId, {
              onSuccess: () => setDeactivatingBusiness(null),
            });
          }}
        />
      )}

      {/* Modal Eliminar definitivamente */}
      {deletingBusiness && (
        <DeleteBusinessModal
          isOpen={true}
          onClose={() => setDeletingBusiness(null)}
          businessId={deletingBusiness.id}
          businessName={deletingBusiness.name}
        />
      )}
    </div>
  );
};
