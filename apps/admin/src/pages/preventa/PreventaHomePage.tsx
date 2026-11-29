import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MapPinLine,
  SignOut,
  CircleNotch,
  WarningCircle,
  Storefront,
  MagnifyingGlass,
  Plus,
  WifiSlash,
  CloudArrowUp,
  CaretRight,
  CheckCircle,
  Clock,
  X,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  getPreventaSettings,
  getMyPreventaRoute,
  getPreventaCustomers,
  type MyRouteCustomer,
  type MyRouteResponse,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import {
  formatCordobas,
  formatHumanDateYmd,
  formatNoOrderReason,
  formatVisitTime,
  getManaguaTodayYmd,
} from '../../utils/preventaFormatters';
import {
  enqueueOfflineVisit,
  readQueuedVisits,
  readRouteCache,
  saveRouteCache,
  syncQueuedNoOrderVisits,
  type QueuedNoOrderVisit,
} from '../../store/preventaOfflineQueue.store';
import {
  SellerCustomerDetailSheet,
  fromPreventaCustomer,
  type SellerCustomerViewModel,
} from '../../components/preventa/SellerCustomerDetailSheet';
import { SellerNewCustomerSheet } from '../../components/preventa/SellerNewCustomerSheet';

type RouteTab = 'ALL' | 'PENDING' | 'VISITED';

export const PreventaHomePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const businessId = user?.businessId || '';
  const userId = user?.id || '';

  const [selectedDate, setSelectedDate] = useState<string>(() => getManaguaTodayYmd());
  const [activeTab, setActiveTab] = useState<RouteTab>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [queuedVisits, setQueuedVisits] = useState<QueuedNoOrderVisit[]>(() =>
    readQueuedVisits(businessId, userId),
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<SellerCustomerViewModel | null>(null);
  const [isNewCustomerOpen, setIsNewCustomerOpen] = useState(false);

  useEffect(() => {
    setQueuedVisits(readQueuedVisits(businessId, userId));
  }, [businessId, userId]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Configuración de Preventa (también valida que PREVENTA siga activo, sin usePosWebDevice)
  const {
    data: settings,
    isLoading: isLoadingSettings,
    error: settingsError,
  } = useQuery({
    queryKey: ['preventa', 'home-check', businessId],
    queryFn: () => getPreventaSettings(),
    retry: false,
    staleTime: 30000,
    refetchOnWindowFocus: true,
  });

  // Mi ruta del día seleccionado (con respaldo de caché local si se cae la red)
  const {
    data: myRouteData,
    isLoading: isLoadingRoute,
    refetch: refetchMyRoute,
  } = useQuery<MyRouteResponse>({
    queryKey: ['preventa', 'my-route', businessId, userId, selectedDate],
    queryFn: async () => {
      try {
        const res = await getMyPreventaRoute({ date: selectedDate });
        saveRouteCache(businessId, userId, selectedDate, res);
        return res;
      } catch (err) {
        const cached = readRouteCache(businessId, userId, selectedDate);
        if (cached) return cached;
        throw err;
      }
    },
    enabled: Boolean(businessId && userId),
    retry: false,
    staleTime: 10000,
    placeholderData: () => readRouteCache(businessId, userId, selectedDate) ?? undefined,
  });

  // Búsqueda "Buscar otro cliente tuyo"
  const { data: searchCustomersData, isFetching: isSearchingCustomers } = useQuery({
    queryKey: ['preventa', 'seller-search', businessId, debouncedSearch],
    queryFn: () => getPreventaCustomers({ search: debouncedSearch, limit: 20 }),
    enabled: debouncedSearch.length > 0 && isOnline,
    staleTime: 15000,
  });

  const flushOfflineQueue = useCallback(async () => {
    if (!businessId || !userId) return;
    const pendingNow = readQueuedVisits(businessId, userId);
    if (pendingNow.length === 0) {
      setQueuedVisits([]);
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setQueuedVisits(pendingNow);
      return;
    }

    setIsSyncingQueue(true);
    try {
      const result = await syncQueuedNoOrderVisits(businessId, userId);
      setQueuedVisits(result.remaining);
      if (result.synced > 0) {
        toast.success(
          result.synced === 1
            ? 'Se envió 1 visita pendiente'
            : `Se enviaron ${result.synced} visitas pendientes`,
        );
        queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
        refetchMyRoute();
      }
    } finally {
      setIsSyncingQueue(false);
    }
  }, [businessId, userId, queryClient, refetchMyRoute]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushOfflineQueue();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Sincronizar al montar si hay visitas guardadas y hay conexión
    if (typeof navigator === 'undefined' || navigator.onLine) {
      flushOfflineQueue();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushOfflineQueue]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const errCode = (settingsError as any)?.response?.data?.code;
  const errMessage = (settingsError as any)?.response?.data?.message;
  const isInactive = errCode === 'PREVENTA_INACTIVE';

  const businessName = (user as any)?.business?.name || 'Tu negocio';

  // Mapa de visitas pendientes en cola local para la fecha seleccionada
  const queuedByCustomerId = useMemo(() => {
    const map = new Map<string, QueuedNoOrderVisit>();
    for (const q of queuedVisits) {
      if (q.visitDate === selectedDate) {
        map.set(q.customerId, q);
      }
    }
    return map;
  }, [queuedVisits, selectedDate]);

  // Lista aplanada de clientes de ruta para el día seleccionado (en orden)
  const routeCustomers = useMemo(() => {
    if (!myRouteData?.routes) return [];
    const list: Array<MyRouteCustomer & { routeName: string; displayIndex: number }> = [];
    let counter = 0;
    for (const route of myRouteData.routes) {
      for (const c of route.customers) {
        counter += 1;
        list.push({
          ...c,
          routeName: route.name,
          displayIndex: counter,
        });
      }
    }
    return list;
  }, [myRouteData]);

  const routeNamesLabel = useMemo(() => {
    if (!myRouteData?.routes || myRouteData.routes.length === 0) return null;
    return myRouteData.routes.map((r) => r.name).join(' · ');
  }, [myRouteData]);

  const progress = useMemo(() => {
    const total = routeCustomers.length;
    let visited = 0;
    for (const c of routeCustomers) {
      const hasServerVisit = Boolean(c.visit || (c.status && c.status !== 'PENDING'));
      const hasQueued = queuedByCustomerId.has(c.id);
      if (hasServerVisit || hasQueued) {
        visited += 1;
      }
    }
    return {
      total,
      visited,
      pending: Math.max(0, total - visited),
    };
  }, [routeCustomers, queuedByCustomerId]);

  const filteredRouteCustomers = useMemo(() => {
    return routeCustomers.filter((c) => {
      const isVisited = Boolean(
        c.visit || (c.status && c.status !== 'PENDING') || queuedByCustomerId.has(c.id),
      );
      if (activeTab === 'PENDING') return !isVisited;
      if (activeTab === 'VISITED') return isVisited;
      return true;
    });
  }, [routeCustomers, activeTab, queuedByCustomerId]);

  const handleVisitQueuedOffline = (item: QueuedNoOrderVisit) => {
    const next = enqueueOfflineVisit(businessId, userId, item);
    setQueuedVisits(next);
  };

  const handleVisitRecorded = () => {
    queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
    refetchMyRoute();
  };

  const handleCustomerUpdated = (updated: SellerCustomerViewModel) => {
    setSelectedCustomer(updated);
    queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'seller-search'] });
    refetchMyRoute();
  };

  if (isLoadingSettings && !myRouteData) {
    return (
      <div className="min-h-[100dvh] bg-[#FAFAFA] flex flex-col items-center justify-center p-6 text-gray-500">
        <CircleNotch size={24} className="animate-spin text-gray-700 mb-3" />
        <p className="text-xs font-medium">Preparando tu espacio de preventa…</p>
      </div>
    );
  }

  if (isInactive) {
    return (
      <div className="min-h-[100dvh] bg-[#FAFAFA] flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
            <WarningCircle size={26} weight="fill" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-gray-900">
              Módulo de preventa inactivo
            </h1>
            <p className="text-[13px] text-gray-600 leading-relaxed">
              {typeof errMessage === 'string' && errMessage.trim()
                ? errMessage
                : 'El módulo de preventa no está activo en este negocio. Hablá con tu encargado.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <SignOut size={16} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    );
  }

  const pendingQueueCount = queuedVisits.length;
  const showOfflineBanner = !isOnline || pendingQueueCount > 0;
  const allowSellerCreateCustomers = settings?.allowSellerCreateCustomers !== false;

  return (
    <div className="min-h-[100dvh] bg-[#FAFAFA] flex flex-col">
      {/* Encabezado compacto móvil + banner sin conexión siempre visible */}
      <div className="sticky top-0 z-30 shrink-0">
        <header className="bg-white border-b border-gray-200 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center shrink-0">
              <Storefront size={18} weight="bold" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate leading-tight">
                {businessName}
              </p>
              <p className="text-xs text-gray-500 truncate leading-tight mt-0.5">
                Preventa · {user?.name || 'Vendedor'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] px-3 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SignOut size={15} />
            <span>Salir</span>
          </button>
        </header>

        {/* Banner de sin conexión / visitas pendientes de enviar */}
        {showOfflineBanner && (
          <div
            role="status"
            className={`px-3.5 py-2.5 border-b text-xs font-medium flex items-center justify-between gap-2.5 ${
              !isOnline
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {!isOnline ? (
                <WifiSlash size={16} weight="bold" className="text-amber-700 shrink-0" />
              ) : (
                <CloudArrowUp size={16} weight="bold" className="text-blue-700 shrink-0" />
              )}
              <span className="leading-snug">
                {!isOnline
                  ? pendingQueueCount > 0
                    ? `Sin conexión. ${pendingQueueCount} ${pendingQueueCount === 1 ? 'visita pendiente' : 'visitas pendientes'} de enviar.`
                    : 'Sin conexión. Las visitas que registrés se guardan y se envían al volver la señal.'
                  : isSyncingQueue
                    ? `Enviando ${pendingQueueCount} ${pendingQueueCount === 1 ? 'visita pendiente' : 'visitas pendientes'}…`
                    : `${pendingQueueCount} ${pendingQueueCount === 1 ? 'visita pendiente' : 'visitas pendientes'} de enviar.`}
              </span>
            </div>

            {isOnline && pendingQueueCount > 0 && !isSyncingQueue && (
              <button
                type="button"
                onClick={flushOfflineQueue}
                className="min-h-[36px] px-2.5 rounded-lg bg-blue-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Enviar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Cuerpo principal optimizado para 360 px */}
      <main className="flex-1 px-3.5 py-3.5 flex flex-col gap-3.5 max-w-md w-full mx-auto pb-8">
        {/* Cabecera de fecha, ruta y progreso */}
        <section className="bg-white rounded-2xl border border-gray-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-gray-900 leading-tight">
                Mi ruta de hoy
              </h1>
              <p className="text-xs text-gray-500 mt-0.5 truncate">
                {formatHumanDateYmd(selectedDate)}
              </p>
            </div>

            <label className="inline-flex items-center shrink-0">
              <span className="sr-only">Cambiar fecha de ruta</span>
              <input
                type="date"
                aria-label="Fecha de ruta"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="min-h-[44px] px-3 rounded-xl border border-gray-200 bg-gray-50 text-xs font-semibold text-gray-900 focus:outline-none focus:border-gray-900"
              />
            </label>
          </div>

          {routeNamesLabel && (
            <div className="pt-2.5 border-t border-gray-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-gray-900 truncate">
                  {routeNamesLabel}
                </span>
                <span className="text-xs font-semibold text-gray-700 shrink-0">
                  {progress.visited} de {progress.total} visitados
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                <div
                  className="h-full bg-gray-900 rounded-full transition-all duration-300"
                  style={{
                    width:
                      progress.total > 0
                        ? `${Math.round((progress.visited / progress.total) * 100)}%`
                        : '0%',
                  }}
                />
              </div>
            </div>
          )}
        </section>

        {/* Buscador "Buscar otro cliente tuyo" y "+ Cliente nuevo" */}
        <div className="flex flex-col gap-2">
          <div className="relative w-full">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar otro cliente tuyo"
              className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 focus:outline-none focus:border-gray-900"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {allowSellerCreateCustomers && (
            <button
              type="button"
              onClick={() => setIsNewCustomerOpen(true)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} weight="bold" />
              <span>Cliente nuevo</span>
            </button>
          )}
        </div>

        {/* Resultados de búsqueda fuera de ruta */}
        {debouncedSearch.length > 0 ? (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <p className="text-xs font-semibold text-gray-700">
                Resultados para &ldquo;{debouncedSearch}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="text-xs font-medium text-gray-600 underline cursor-pointer"
              >
                Ver mi ruta
              </button>
            </div>

            {!isOnline ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-5 text-center text-xs text-gray-600">
                Sin conexión no se puede buscar fuera de la ruta de hoy.
              </div>
            ) : isSearchingCustomers ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 flex items-center justify-center gap-2 text-xs text-gray-500">
                <CircleNotch size={16} className="animate-spin" />
                <span>Buscando clientes…</span>
              </div>
            ) : (searchCustomersData?.items || []).length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center text-xs text-gray-500">
                No encontramos clientes tuyos con ese dato.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(searchCustomersData?.items || []).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCustomer(fromPreventaCustomer(c))}
                    className="w-full text-left bg-white rounded-2xl border border-gray-200/90 p-3.5 space-y-1.5 hover:border-gray-400 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{c.name}</p>
                        {c.contactName && (
                          <p className="text-xs text-gray-600 truncate">{c.contactName}</p>
                        )}
                      </div>
                      <CaretRight size={16} className="text-gray-400 shrink-0 mt-0.5" />
                    </div>
                    {(c.address || c.reference) && (
                      <p className="text-xs text-gray-500 truncate">{c.address || c.reference}</p>
                    )}
                    {c.creditSummary && (
                      <div className="flex items-center gap-2 flex-wrap pt-1">
                        <span className="text-xs font-medium text-gray-700">
                          Saldo: {formatCordobas(c.creditSummary.balance)}
                        </span>
                        {c.creditSummary.overdueCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                            <WarningCircle size={12} weight="fill" />
                            <span>
                              {c.creditSummary.overdueCount} vencida
                              {c.creditSummary.overdueCount === 1 ? '' : 's'}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Pestañas Todos / Pendientes / Visitados */}
            {routeCustomers.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5 bg-gray-100 p-1 rounded-xl border border-gray-200/80">
                {(
                  [
                    { id: 'ALL', label: 'Todos', count: progress.total },
                    { id: 'PENDING', label: 'Pendientes', count: progress.pending },
                    { id: 'VISITED', label: 'Visitados', count: progress.visited },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            )}

            {/* Lista de clientes de la ruta del día */}
            {isLoadingRoute && !myRouteData ? (
              <div className="bg-white rounded-2xl border border-gray-200/80 p-8 flex items-center justify-center gap-2 text-xs text-gray-500">
                <CircleNotch size={18} className="animate-spin" />
                <span>Cargando tu ruta…</span>
              </div>
            ) : routeCustomers.length === 0 ? (
              <section className="bg-white rounded-2xl border border-gray-200/80 p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-700 flex items-center justify-center mx-auto">
                  <MapPinLine size={24} />
                </div>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">
                  Hoy no tenés ruta asignada. Podés buscar un cliente tuyo.
                </p>
              </section>
            ) : filteredRouteCustomers.length === 0 ? (
              <section className="bg-white rounded-2xl border border-gray-200/80 p-6 text-center text-xs text-gray-500">
                {activeTab === 'PENDING'
                  ? 'Ya visitaste todos los clientes de esta ruta.'
                  : 'Todavía no registraste visitas en esta ruta.'}
              </section>
            ) : (
              <div className="space-y-2.5">
                {filteredRouteCustomers.map((c) => {
                  const queued = queuedByCustomerId.get(c.id) || null;
                  const hasServerVisit = Boolean(c.visit || (c.status && c.status !== 'PENDING'));
                  const isVisited = hasServerVisit || Boolean(queued);

                  let statusText = 'Pendiente';
                  let statusTone = 'bg-gray-100 text-gray-700 border-gray-200';
                  if (!hasServerVisit && queued) {
                    statusText = 'Sin pedido · pendiente de enviar';
                    statusTone = 'bg-amber-50 text-amber-800 border-amber-200';
                  } else if (c.visit && c.visit.outcome === 'NO_ORDER') {
                    const timeStr = formatVisitTime(c.visit.visitedAt);
                    statusText = `Sin pedido · ${formatNoOrderReason(c.visit.noOrderReason)}${
                      timeStr ? ` · ${timeStr}` : ''
                    }`;
                    statusTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  } else if (c.visit) {
                    const timeStr = formatVisitTime(c.visit.visitedAt);
                    statusText = `Visitado${timeStr ? ` · ${timeStr}` : ''}`;
                    statusTone = 'bg-emerald-50 text-emerald-800 border-emerald-200';
                  }

                  const hasOverdue = (c.creditSummary?.overdueCount ?? 0) > 0;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCustomer(c)}
                      className="w-full text-left bg-white rounded-2xl border border-gray-200/90 p-3.5 space-y-2 hover:border-gray-400 active:bg-gray-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                              isVisited
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {c.displayIndex}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-gray-900 leading-snug">
                              {c.name}
                            </p>
                            {c.contactName && (
                              <p className="text-xs text-gray-600 mt-0.5 truncate">
                                {c.contactName}
                              </p>
                            )}
                            {(c.address || c.reference) && (
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                                {c.address || c.reference}
                              </p>
                            )}
                          </div>
                        </div>
                        <CaretRight size={16} className="text-gray-400 shrink-0 mt-1" />
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-gray-100">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${statusTone}`}
                        >
                          {!hasServerVisit && queued ? (
                            <Clock size={12} weight="bold" />
                          ) : hasServerVisit ? (
                            <CheckCircle size={12} weight="fill" />
                          ) : null}
                          <span>{statusText}</span>
                        </span>

                        {c.creditSummary && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-gray-800">
                              Saldo: {formatCordobas(c.creditSummary.balance)}
                            </span>
                            {hasOverdue && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
                                <WarningCircle size={12} weight="fill" />
                                <span>
                                  {c.creditSummary.overdueCount} vencida
                                  {c.creditSummary.overdueCount === 1 ? '' : 's'}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* Ficha del cliente */}
      <SellerCustomerDetailSheet
        customer={selectedCustomer}
        queuedVisit={
          selectedCustomer ? queuedByCustomerId.get(selectedCustomer.id) || null : null
        }
        visitDate={selectedDate}
        requireGpsOnVisit={Boolean(settings?.requireGpsOnVisit)}
        onClose={() => setSelectedCustomer(null)}
        onVisitRecorded={handleVisitRecorded}
        onVisitQueuedOffline={handleVisitQueuedOffline}
        onCustomerUpdated={handleCustomerUpdated}
      />

      {/* Hoja Cliente nuevo */}
      <SellerNewCustomerSheet
        isOpen={isNewCustomerOpen}
        onClose={() => setIsNewCustomerOpen(false)}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: ['preventa', 'my-route'] });
          queryClient.invalidateQueries({ queryKey: ['preventa', 'seller-search'] });
        }}
      />
    </div>
  );
};
