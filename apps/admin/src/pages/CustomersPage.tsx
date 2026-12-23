import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getCustomers,
  getCustomer,
  updateCustomerStatus,
  type Customer,
} from 'api-client';
import {
  User,
  UserPlus,
  UserMinus,
  UserCheck,
  MagnifyingGlass,
  MapPin,
  PencilSimple,
  CircleNotch,
  Clock,
  WhatsappLogo,
  CaretLeft,
  CaretRight,
  ClockCounterClockwise,
  Prohibit,
  IdentificationCard,
  Buildings,
  Receipt,
} from '@phosphor-icons/react';
import { toast } from 'react-hot-toast';
import { formatRelative } from '../utils/formatDate';
import { formatCurrency } from '../utils/formatters';
import { CustomerFormModal } from '../components/customers/CustomerFormModal';
import { CustomerStatusModal } from '../components/customers/CustomerStatusModal';
import { CustomerDetailModal } from '../components/customers/CustomerDetailModal';
import { useAuthStore } from '../store/auth.store';
import { useUserPermissions } from '../utils/userPermissions';
import { useMyProducts } from '../hooks/useMyProducts';

const formatPhoneDisplay = (phone?: string | null): string => {
  const clean = (phone ?? '').trim();
  if (!clean) return 'Sin teléfono';
  if (clean.startsWith('+') || clean.startsWith('505')) return clean;
  return `+505 ${clean}`;
};

const getWhatsAppUrl = (phone?: string | null): string | null => {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 7) return null;
  if (digits.length === 8) return `https://wa.me/505${digits}`;
  return `https://wa.me/${digits}`;
};

export const CustomersPage = () => {
  const { id: routeCustomerId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const perms = useUserPermissions();

  const isPosManager = perms.canEdit(
    'customers_credit',
    user?.role === 'ENCARGADO' || user?.role === 'SUPERADMIN',
  );
  const { data: productsData } = useMyProducts(Boolean(user?.businessId));
  const hasCarteraCobro = Boolean(
    productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE',
  );
  const isDeliveryActive = Boolean(
    productsData?.products?.DELIVERY?.status === 'ACTIVE',
  );
  const isCitasActive = Boolean(
    productsData?.products?.CITAS?.status === 'ACTIVE',
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [onlyWithBalance, setOnlyWithBalance] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 20;

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Modal único Crear / Editar
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  // Modal de Desactivar y estado de Reactivar directo
  const [customerToDeactivate, setCustomerToDeactivate] = useState<Customer | null>(null);
  const [reactivatingCustomerId, setReactivatingCustomerId] = useState<string | null>(null);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Query customers (siempre envía status explícito, por defecto 'active')
  const { data, isLoading } = useQuery({
    queryKey: [
      'customers',
      {
        search: debouncedSearch,
        status: statusFilter,
        onlyWithBalance: hasCarteraCobro && onlyWithBalance ? true : undefined,
        page,
        limit,
      },
    ],
    queryFn: () =>
      getCustomers({
        search: debouncedSearch,
        status: statusFilter,
        onlyWithBalance: hasCarteraCobro && onlyWithBalance ? true : undefined,
        page,
        limit,
      }),
    placeholderData: (prev) => prev,
  });

  const customers = data?.items || [];
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 1;

  // Open detail if route param exists
  useEffect(() => {
    if (routeCustomerId) {
      const match = customers.find((c) => c.id === routeCustomerId);
      if (match) {
        setSelectedCustomer(match);
        setIsHistoryOpen(true);
      }
    }
  }, [routeCustomerId, customers]);

  const refreshCustomersList = (updatedCustomer?: Customer) => {
    queryClient.invalidateQueries({ queryKey: ['customers'] });
    if (updatedCustomer && selectedCustomer?.id === updatedCustomer.id) {
      queryClient.invalidateQueries({ queryKey: ['customer-history', updatedCustomer.id] });
      setSelectedCustomer((prev) => (prev ? { ...prev, ...updatedCustomer } : updatedCustomer));
    }
  };

  const handleOpenHistory = (customer: Customer) => {
    setSelectedCustomer(customer);
    setIsHistoryOpen(true);
  };

  const handleCloseHistory = () => {
    setIsHistoryOpen(false);
    if (routeCustomerId) {
      navigate('/customers', { replace: true });
    }
  };

  const handleOpenCreate = () => {
    setEditingCustomer(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (customer: Customer) => {
    setEditingCustomer(customer);
    setIsFormModalOpen(true);
  };

  const handleViewCustomerById = async (customerId: string) => {
    const existing = customers.find((c) => c.id === customerId);
    if (existing) {
      handleOpenHistory(existing);
      return;
    }
    try {
      const fetched = await getCustomer(customerId);
      if (fetched) {
        handleOpenHistory(fetched);
      }
    } catch {
      toast.error('No se pudo abrir la ficha del cliente.');
    }
  };

  const handleReactivateDirect = async (customer: Customer) => {
    setReactivatingCustomerId(customer.id);
    try {
      const updated = await updateCustomerStatus(customer.id, true);
      toast.success('Cliente reactivado correctamente');
      refreshCustomersList(updated);
    } catch (err: any) {
      const rawMessage =
        err?.response?.data?.message || err?.message || 'Error al reactivar el cliente';
      toast.error(Array.isArray(rawMessage) ? rawMessage.join(', ') : String(rawMessage));
    } finally {
      setReactivatingCustomerId(null);
    }
  };

  const renderActivitySummary = (customer: Customer) => {
    const salesCount = Number(customer._count?.sales ?? 0);
    const ordersCount = Number(customer._count?.orders ?? 0);
    const appointmentsCount = Number(customer._count?.appointments ?? 0);
    const creditAccountsCount = Number(customer._count?.creditAccounts ?? 0);

    const pills: string[] = [];
    if (salesCount > 0) {
      pills.push(`${salesCount} ${salesCount === 1 ? 'venta' : 'ventas'}`);
    }
    if (ordersCount > 0) {
      pills.push(`${ordersCount} ${ordersCount === 1 ? 'pedido' : 'pedidos'}`);
    }
    if (appointmentsCount > 0) {
      pills.push(`${appointmentsCount} ${appointmentsCount === 1 ? 'cita' : 'citas'}`);
    }
    if (pills.length === 0 && creditAccountsCount > 0) {
      pills.push(`${creditAccountsCount} ${creditAccountsCount === 1 ? 'crédito' : 'créditos'}`);
    }

    const relativeDate = customer.lastConfirmedAt
      ? formatRelative(customer.lastConfirmedAt)
      : customer.updatedAt
      ? formatRelative(customer.updatedAt)
      : customer.createdAt
      ? formatRelative(customer.createdAt)
      : '—';

    return (
      <div className="space-y-1">
        {pills.length > 0 ? (
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-surface-2 text-nx-ink">
            <Receipt size={12} />
            <span>{pills.join(' • ')}</span>
          </div>
        ) : (
          <span className="text-xs text-nx-ink-3 block">Sin ventas aún</span>
        )}
        <div className="text-xs text-nx-ink-2 flex items-center gap-1">
          <Clock size={12} className="text-nx-ink-3 shrink-0" />
          <span>{relativeDate}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-nx-ink leading-tight flex items-center gap-2">
            <span>Clientes</span>
            <span className="text-xs font-normal px-2.5 py-0.5 bg-nx-surface-2 text-nx-ink-2 rounded-full">
              {total} {total === 1 ? 'cliente' : 'clientes'}
            </span>
          </h2>
          <p className="text-xs text-nx-ink-2 mt-1">
            Gestioná el directorio de clientes, direcciones de entrega y límites de crédito.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
        >
          <UserPlus size={16} weight="bold" />
          <span>+ Nuevo cliente</span>
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-nx-surface p-3.5 rounded-xl border border-nx-border shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Status Tabs: Activos / Inactivos / Todos */}
          <div className="flex items-center bg-nx-surface-2 p-1 rounded-xl w-full sm:w-auto">
            {(
              [
                { id: 'active', label: 'Activos' },
                { id: 'inactive', label: 'Inactivos' },
                { id: 'all', label: 'Todos' },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPage(1);
                  }}
                  className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-nx-surface text-nx-ink shadow-2xs'
                      : 'text-nx-ink-2 hover:text-nx-ink'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Filtro Solo con saldo (si tiene Cartera de Cobro) */}
          {hasCarteraCobro && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-nx-ink-2 cursor-pointer select-none px-3 py-1.5 rounded-lg border border-nx-border-strong hover:bg-nx-surface-2 transition-colors">
              <input
                type="checkbox"
                checked={onlyWithBalance}
                onChange={(e) => {
                  setOnlyWithBalance(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-nx-border-strong text-nx-ink focus:ring-nx-ink h-4 w-4"
              />
              <span>Solo con saldo pendiente</span>
            </label>
          )}
        </div>

        {/* Search input */}
        <div className="flex items-center gap-2.5 bg-nx-surface-2 px-3 py-2 rounded-lg border border-nx-border">
          <MagnifyingGlass size={16} className="text-nx-ink-3 shrink-0" />
          <input
            type="text"
            placeholder="Buscar por nombre, teléfono, cédula/RUC o código..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-xs sm:text-sm text-nx-ink placeholder:text-nx-ink-3 outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="text-xs text-nx-ink-2 hover:text-nx-ink px-2 font-medium cursor-pointer"
            >
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block bg-nx-surface rounded-xl border border-nx-border shadow-2xs overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-nx-border text-xs font-semibold text-nx-ink-2 uppercase tracking-wider bg-nx-surface-2/50">
              <th className="py-3.5 px-5">Cliente</th>
              <th className="py-3.5 px-4">Teléfono / Cédula</th>
              <th className="py-3.5 px-4">Dirección y referencia</th>
              {hasCarteraCobro && <th className="py-3.5 px-4">Crédito y saldo</th>}
              <th className="py-3.5 px-4">Actividad</th>
              <th className="py-3.5 px-5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 text-xs text-nx-ink-2">
            {isLoading ? (
              <tr>
                <td colSpan={hasCarteraCobro ? 6 : 5} className="py-12 text-center text-nx-ink-3">
                  <CircleNotch size={24} className="animate-spin mx-auto mb-2 text-nx-ink-3" />
                  Cargando clientes...
                </td>
              </tr>
            ) : customers.length === 0 ? (
              <tr>
                <td colSpan={hasCarteraCobro ? 6 : 5} className="py-12 text-center text-nx-ink-3 space-y-1">
                  <User size={32} className="mx-auto text-nx-ink-3 mb-2" />
                  <p className="font-medium text-nx-ink-2 text-xs">No se encontraron clientes</p>
                  <p className="text-xs text-nx-ink-3">
                    {debouncedSearch
                      ? 'No hay clientes que coincidan con la búsqueda.'
                      : 'Agregá tu primer cliente con el botón "+ Nuevo cliente".'}
                  </p>
                </td>
              </tr>
            ) : (
              customers.map((customer) => {
                const initials = customer.name
                  ? customer.name
                      .split(' ')
                      .slice(0, 2)
                      .map((n) => n[0])
                      .join('')
                      .toUpperCase()
                  : 'CL';
                const isInactive = customer.isActive === false;
                const waUrl = getWhatsAppUrl(customer.phone);
                const balance = Number(customer.currentBalance ?? customer.balance ?? 0);
                const hasCreditLimit =
                  customer.creditLimit !== null && customer.creditLimit !== undefined;

                return (
                  <tr
                    key={customer.id}
                    className={`hover:bg-nx-surface-2/60 transition-colors ${
                      isInactive ? 'opacity-75 bg-nx-surface-2/30' : ''
                    }`}
                  >
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-nx-accent-soft text-nx-accent-ink flex items-center justify-center font-bold text-xs shrink-0">
                          {initials}
                        </div>
                        <div className="space-y-0.5">
                          <div className="font-semibold text-nx-ink flex flex-wrap items-center gap-1.5">
                            <span>{customer.name}</span>
                            {isInactive && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-border-strong text-nx-ink-2">
                                Inactivo
                              </span>
                            )}
                            {customer.isBlocked && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                                <Prohibit size={12} /> Bloqueado
                              </span>
                            )}
                          </div>
                          {customer.email && (
                            <p className="text-xs text-nx-ink-2">{customer.email}</p>
                          )}
                          {(customer.group?.name || customer.externalCode) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {customer.group?.name && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800/60">
                                  <Buildings size={12} />
                                  <span>{customer.group.name}</span>
                                </span>
                              )}
                              {customer.externalCode && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-medium bg-nx-surface-2 text-nx-ink-2">
                                  Carnet: {customer.externalCode}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-mono ${
                              customer.phone ? 'text-nx-ink font-medium' : 'text-nx-ink-3 italic'
                            }`}
                          >
                            {formatPhoneDisplay(customer.phone)}
                          </span>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded-md text-emerald-600 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors"
                              title="Abrir chat en WhatsApp"
                            >
                              <WhatsappLogo size={15} weight="fill" />
                            </a>
                          )}
                        </div>
                        {customer.ruc && (
                          <div className="flex items-center gap-1 text-xs text-nx-ink-2">
                            <IdentificationCard size={13} className="text-nx-ink-3 shrink-0" />
                            <span>{customer.ruc}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 max-w-xs">
                      {customer.lastAddressText || customer.deliveryReference ? (
                        <div className="space-y-1">
                          {customer.lastAddressText && (
                            <div className="flex items-start gap-1.5">
                              <MapPin
                                size={14}
                                className={`shrink-0 mt-0.5 ${
                                  customer.lastLatitude ? 'text-nx-accent' : 'text-nx-ink-3'
                                }`}
                              />
                              <span
                                className="truncate text-nx-ink-2 font-medium"
                                title={customer.lastAddressText}
                              >
                                {customer.lastAddressText}
                              </span>
                            </div>
                          )}
                          {customer.deliveryReference && (
                            <p
                              className="text-xs text-nx-ink-2 truncate pl-5"
                              title={customer.deliveryReference}
                            >
                              Ref.: {customer.deliveryReference}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-nx-ink-3 italic">Sin dirección registrada</span>
                      )}
                    </td>

                    {hasCarteraCobro && (
                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <div className="text-xs">
                            <span className="text-nx-ink-2">Saldo: </span>
                            <span
                              className={`font-mono font-bold ${
                                balance > 0.005 ? 'text-amber-700 dark:text-amber-300' : 'text-nx-ink-2'
                              }`}
                            >
                              {formatCurrency(balance)}
                            </span>
                          </div>
                          <div className="text-xs text-nx-ink-2">
                            <span>Límite: </span>
                            <span className="font-mono font-medium text-nx-ink-2">
                              {hasCreditLimit
                                ? formatCurrency(Number(customer.creditLimit))
                                : 'Sin límite'}
                            </span>
                          </div>
                        </div>
                      </td>
                    )}

                    <td className="py-3.5 px-4">{renderActivitySummary(customer)}</td>

                    <td className="py-3.5 px-5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenHistory(customer)}
                          className="p-1.5 rounded-lg text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
                          title="Ver historial del cliente"
                        >
                          <ClockCounterClockwise size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(customer)}
                          className="p-1.5 rounded-lg text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors cursor-pointer"
                          title="Editar cliente"
                        >
                          <PencilSimple size={16} />
                        </button>
                        {isPosManager && (
                          isInactive ? (
                            <button
                              type="button"
                              onClick={() => handleReactivateDirect(customer)}
                              disabled={reactivatingCustomerId === customer.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 transition-colors cursor-pointer disabled:opacity-50"
                              title="Reactivar cliente"
                            >
                              {reactivatingCustomerId === customer.id ? (
                                <CircleNotch size={14} className="animate-spin" />
                              ) : (
                                <UserCheck size={14} weight="bold" />
                              )}
                              <span>Reactivar</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCustomerToDeactivate(customer)}
                              className="p-1.5 rounded-lg text-nx-ink-2 hover:text-amber-700 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60 transition-colors cursor-pointer"
                              title="Desactivar cliente"
                            >
                              <UserMinus size={16} />
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-nx-border bg-nx-surface-2/50 text-xs text-nx-ink-2">
            <div>
              Página <span className="font-semibold text-nx-ink">{page}</span> de{' '}
              <span className="font-semibold text-nx-ink">{totalPages}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="p-1.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <CaretLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <CaretRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="bg-nx-surface rounded-xl p-8 border border-nx-border text-center text-xs text-nx-ink-3">
            <CircleNotch size={24} className="animate-spin mx-auto mb-2 text-nx-ink-3" />
            Cargando clientes...
          </div>
        ) : customers.length === 0 ? (
          <div className="bg-nx-surface rounded-xl p-8 border border-nx-border text-center text-xs text-nx-ink-3">
            <User size={32} className="mx-auto text-nx-ink-3 mb-2" />
            <p className="font-medium text-nx-ink-2">No se encontraron clientes</p>
          </div>
        ) : (
          customers.map((customer) => {
            const isInactive = customer.isActive === false;
            const waUrl = getWhatsAppUrl(customer.phone);
            const balance = Number(customer.currentBalance ?? customer.balance ?? 0);
            const hasCreditLimit =
              customer.creditLimit !== null && customer.creditLimit !== undefined;

            return (
              <div
                key={customer.id}
                className={`bg-nx-surface rounded-xl p-4 border border-nx-border shadow-2xs space-y-3 ${
                  isInactive ? 'opacity-80 bg-nx-surface-2/40' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-semibold text-nx-ink text-sm flex flex-wrap items-center gap-1.5">
                      <span className="break-words">{customer.name}</span>
                      {isInactive && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-nx-border-strong text-nx-ink-2">
                          Inactivo
                        </span>
                      )}
                      {customer.isBlocked && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                          Bloqueado
                        </span>
                      )}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-nx-ink-2">
                      <span className="font-mono">{formatPhoneDisplay(customer.phone)}</span>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-600 dark:text-emerald-300 p-0.5"
                          title="Abrir WhatsApp"
                        >
                          <WhatsappLogo size={15} weight="fill" />
                        </a>
                      )}
                      {customer.ruc && (
                        <span className="text-nx-ink-2">• Cédula/RUC: {customer.ruc}</span>
                      )}
                    </div>

                    {customer.email && (
                      <p className="text-xs text-nx-ink-2 break-all">{customer.email}</p>
                    )}

                    {(customer.group?.name || customer.externalCode) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {customer.group?.name && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-800/60">
                            <Buildings size={12} />
                            <span>{customer.group.name}</span>
                          </span>
                        )}
                        {customer.externalCode && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-medium bg-nx-surface-2 text-nx-ink-2">
                            Carnet: {customer.externalCode}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenHistory(customer)}
                      className="p-1.5 rounded-lg text-nx-ink-2 hover:bg-nx-surface-2"
                      title="Ver historial"
                    >
                      <ClockCounterClockwise size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(customer)}
                      className="p-1.5 rounded-lg text-nx-ink-2 hover:bg-nx-surface-2"
                      title="Editar"
                    >
                      <PencilSimple size={16} />
                    </button>
                    {isPosManager && (
                      isInactive ? (
                        <button
                          type="button"
                          onClick={() => handleReactivateDirect(customer)}
                          disabled={reactivatingCustomerId === customer.id}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 inline-flex items-center gap-1"
                          title="Reactivar"
                        >
                          {reactivatingCustomerId === customer.id ? (
                            <CircleNotch size={13} className="animate-spin" />
                          ) : (
                            <UserCheck size={13} weight="bold" />
                          )}
                          <span>Reactivar</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCustomerToDeactivate(customer)}
                          className="p-1.5 rounded-lg text-nx-ink-2 hover:text-amber-700 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60"
                          title="Desactivar"
                        >
                          <UserMinus size={16} />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {(customer.lastAddressText || customer.deliveryReference) && (
                  <div className="text-xs text-nx-ink-2 bg-nx-surface-2 p-2.5 rounded-lg space-y-1">
                    {customer.lastAddressText && (
                      <div className="flex items-start gap-1.5">
                        <MapPin
                          size={14}
                          className={`shrink-0 mt-0.5 ${
                            customer.lastLatitude ? 'text-nx-accent' : 'text-nx-ink-3'
                          }`}
                        />
                        <span className="line-clamp-2">{customer.lastAddressText}</span>
                      </div>
                    )}
                    {customer.deliveryReference && (
                      <p className="text-xs text-nx-ink-2 pl-5">
                        Ref.: {customer.deliveryReference}
                      </p>
                    )}
                  </div>
                )}

                {hasCarteraCobro && (
                  <div className="flex items-center justify-between text-xs bg-nx-surface-2/70 px-3 py-2 rounded-lg border border-nx-border">
                    <div>
                      <span className="text-nx-ink-2">Saldo: </span>
                      <span
                        className={`font-mono font-bold ${
                          balance > 0.005 ? 'text-amber-700 dark:text-amber-300' : 'text-nx-ink'
                        }`}
                      >
                        {formatCurrency(balance)}
                      </span>
                    </div>
                    <div>
                      <span className="text-nx-ink-2">Límite: </span>
                      <span className="font-mono font-medium text-nx-ink-2">
                        {hasCreditLimit
                          ? formatCurrency(Number(customer.creditLimit))
                          : 'Sin límite'}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-nx-ink-2 pt-2 border-t border-nx-border">
                  <span>Actividad:</span>
                  <div>{renderActivitySummary(customer)}</div>
                </div>
              </div>
            );
          })
        )}

        {/* Mobile Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-2 text-xs text-nx-ink-2">
            <span>
              Página {page} de {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 bg-nx-surface border border-nx-border-strong rounded-lg text-xs disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-3 py-1.5 bg-nx-surface border border-nx-border-strong rounded-lg text-xs disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal de Ficha e Historial del Cliente */}
      <CustomerDetailModal
        customer={selectedCustomer}
        isOpen={isHistoryOpen}
        onClose={handleCloseHistory}
        hasCarteraCobro={hasCarteraCobro}
        isDeliveryActive={isDeliveryActive}
        isCitasActive={isCitasActive}
        isPosManager={isPosManager}
        onEdit={(cust) => {
          handleCloseHistory();
          handleOpenEdit(cust);
        }}
        onDeactivate={(cust) => {
          handleCloseHistory();
          setCustomerToDeactivate(cust);
        }}
        onReactivate={(cust) => handleReactivateDirect(cust)}
        isReactivating={
          Boolean(selectedCustomer && reactivatingCustomerId === selectedCustomer.id)
        }
      />

      {/* Modal único Crear / Editar Cliente */}
      <CustomerFormModal
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingCustomer(null);
        }}
        customer={editingCustomer}
        hasCarteraCobro={hasCarteraCobro}
        isPosManager={isPosManager}
        onSuccess={(saved) => refreshCustomersList(saved)}
        onViewCustomer={(id) => handleViewCustomerById(id)}
      />

      {/* Modal de confirmación para Desactivar Cliente */}
      <CustomerStatusModal
        isOpen={Boolean(customerToDeactivate)}
        onClose={() => setCustomerToDeactivate(null)}
        customer={customerToDeactivate}
        onSuccess={(updated) => refreshCustomersList(updated)}
      />
    </div>
  );
};
