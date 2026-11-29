import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  MapPinLine,
  PencilSimple,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Trash,
  FloppyDisk,
  MagnifyingGlass,
  CircleNotch,
  WarningCircle,
  X,
  DotsSixVertical,
  Prohibit,
  Users,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  getPreventaRoutes,
  createPreventaRoute,
  updatePreventaRoute,
  deactivatePreventaRoute,
  setPreventaRouteCustomers,
  getPreventaSellers,
  getPreventaCustomers,
  type PreventaRoute,
  type PreventaCustomer,
  type PreventaVisitFrequency,
} from 'api-client';
import { usePosWebAccess } from '../../hooks/usePosWebAccess';
import { PreventaSubNav } from '../../components/preventa/PreventaSubNav';
import {
  PREVENTA_DAYS_ORDER,
  extractPreventaApiError,
  formatVisitDays,
  formatVisitFrequency,
} from '../../utils/preventaFormatters';

interface RouteOrderItem {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  address: string | null;
}

export const PreventaRutasPage: React.FC = () => {
  const { id: routeIdParam } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isPreventaReadOnly } = usePosWebAccess();

  const [showInactive, setShowInactive] = useState(false);

  // Modal crear / editar ruta
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<PreventaRoute | null>(null);
  const [formName, setFormName] = useState('');
  const [formSellerId, setFormSellerId] = useState('');
  const [formDays, setFormDays] = useState<number[]>([1]);
  const [formFrequency, setFormFrequency] = useState<PreventaVisitFrequency>('WEEKLY');
  const [formAnchorDate, setFormAnchorDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Estado de detalle de ruta (orden y agregado de clientes)
  const [orderedCustomers, setOrderedCustomers] = useState<RouteOrderItem[]>([]);
  const [orderDirty, setOrderDirty] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedCustomerSearch(customerSearch.trim()), 200);
    return () => clearTimeout(t);
  }, [customerSearch]);

  const { data: sellersData } = useQuery({
    queryKey: ['preventa', 'sellers'],
    queryFn: () => getPreventaSellers(),
    staleTime: 30000,
  });

  const {
    data: routesData,
    isLoading: isLoadingRoutes,
    isError: isRoutesError,
    error: routesError,
    refetch: refetchRoutes,
  } = useQuery({
    queryKey: ['preventa', 'routes', { includeInactive: showInactive || Boolean(routeIdParam) }],
    queryFn: () => getPreventaRoutes({ includeInactive: showInactive || Boolean(routeIdParam) }),
    staleTime: 15000,
  });

  const sellers = sellersData?.sellers || [];
  const activeSellers = sellers.filter((s) => s.isActive);
  const routes = routesData?.routes || [];

  const activeRoute = useMemo(
    () => (routeIdParam ? routes.find((r) => r.id === routeIdParam) || null : null),
    [routeIdParam, routes],
  );

  // Clientes actuales de la ruta seleccionada
  const {
    data: routeCustomersData,
    isLoading: isLoadingRouteCustomers,
    refetch: refetchRouteCustomers,
  } = useQuery({
    queryKey: ['preventa', 'route-customers', routeIdParam],
    queryFn: () => getPreventaCustomers({ routeId: routeIdParam, limit: 100 }),
    enabled: Boolean(routeIdParam),
    staleTime: 10000,
  });

  // Clientes disponibles para agregar a la ruta (buscador)
  const { data: availableCustomersData, isLoading: isLoadingAvailable } = useQuery({
    queryKey: ['preventa', 'route-add-search', debouncedCustomerSearch],
    queryFn: () =>
      getPreventaCustomers({
        search: debouncedCustomerSearch || undefined,
        limit: 30,
      }),
    enabled: Boolean(routeIdParam),
    staleTime: 10000,
  });

  useEffect(() => {
    if (!routeIdParam || !routeCustomersData) return;
    const sorted = [...routeCustomersData.items].sort((a, b) => {
      const ordA = a.visitOrder ?? 999999;
      const ordB = b.visitOrder ?? 999999;
      if (ordA !== ordB) return ordA - ordB;
      return a.name.localeCompare(b.name, 'es');
    });
    setOrderedCustomers(
      sorted.map((c) => ({
        id: c.id,
        name: c.name,
        contactName: c.contactName,
        phone: c.phone,
        address: c.address,
      })),
    );
    setOrderDirty(false);
  }, [routeIdParam, routeCustomersData]);

  const invalidateRoutesAndCustomers = () => {
    queryClient.invalidateQueries({ queryKey: ['preventa', 'routes'] });
    queryClient.invalidateQueries({ queryKey: ['preventa', 'customers'] });
    if (routeIdParam) {
      queryClient.invalidateQueries({ queryKey: ['preventa', 'route-customers', routeIdParam] });
    }
  };

  const createRouteMutation = useMutation({
    mutationFn: (dto: Parameters<typeof createPreventaRoute>[0]) => createPreventaRoute(dto),
    onSuccess: (created) => {
      invalidateRoutesAndCustomers();
      setModalOpen(false);
      toast.success(`Ruta "${created.name}" creada`);
    },
    onError: (err: any) => {
      const msg = extractPreventaApiError(err, 'No se pudo crear la ruta.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const updateRouteMutation = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: Parameters<typeof updatePreventaRoute>[1] }) =>
      updatePreventaRoute(id, dto),
    onSuccess: () => {
      invalidateRoutesAndCustomers();
      setModalOpen(false);
      toast.success('Ruta actualizada');
    },
    onError: (err: any) => {
      const msg = extractPreventaApiError(err, 'No se pudo actualizar la ruta.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => deactivatePreventaRoute(id),
    onSuccess: () => {
      invalidateRoutesAndCustomers();
      toast.success('Ruta desactivada');
    },
    onError: (err: any) => {
      toast.error(extractPreventaApiError(err, 'No se pudo desactivar la ruta.'));
    },
  });

  const saveOrderMutation = useMutation({
    mutationFn: ({ routeId, customerIds }: { routeId: string; customerIds: string[] }) =>
      setPreventaRouteCustomers(routeId, customerIds),
    onSuccess: () => {
      setOrderDirty(false);
      invalidateRoutesAndCustomers();
      refetchRouteCustomers();
      toast.success('Orden de clientes guardado');
    },
    onError: (err: any) => {
      toast.error(extractPreventaApiError(err, 'No se pudo guardar el orden de la ruta.'));
    },
  });

  const handleOpenCreate = () => {
    setEditingRoute(null);
    setFormName('');
    setFormSellerId(activeSellers[0]?.id || '');
    setFormDays([1]);
    setFormFrequency('WEEKLY');
    setFormAnchorDate('');
    setFormNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (r: PreventaRoute) => {
    setEditingRoute(r);
    setFormName(r.name);
    setFormSellerId(r.sellerId);
    setFormDays(Array.isArray(r.visitDays) && r.visitDays.length > 0 ? [...r.visitDays] : [1]);
    setFormFrequency(r.visitFrequency === 'BIWEEKLY' ? 'BIWEEKLY' : 'WEEKLY');
    setFormAnchorDate(r.biweeklyAnchorDate || '');
    setFormNotes(r.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  const toggleDay = (day: number) => {
    setFormDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const handleSubmitRoute = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Ingresá un nombre para la ruta.');
      return;
    }
    if (!formSellerId) {
      setFormError('Seleccioná un vendedor activo para la ruta.');
      return;
    }
    if (formDays.length === 0) {
      setFormError('Elegí al menos un día de visita.');
      return;
    }
    if (formFrequency === 'BIWEEKLY' && !formAnchorDate.trim()) {
      setFormError('Elegí la primera semana de visita para la ruta quincenal.');
      return;
    }

    const payload = {
      name: cleanName,
      sellerId: formSellerId,
      visitDays: formDays,
      visitFrequency: formFrequency,
      biweeklyAnchorDate: formFrequency === 'BIWEEKLY' ? formAnchorDate.trim() : null,
      notes: formNotes.trim() || null,
    };

    if (editingRoute) {
      updateRouteMutation.mutate({ id: editingRoute.id, dto: payload });
    } else {
      createRouteMutation.mutate(payload);
    }
  };

  const handleDeactivateRoute = (r: PreventaRoute) => {
    const ok = window.confirm(
      `¿Confirmás desactivar la ruta "${r.name}"? Los clientes seguirán disponibles para asignarlos a otra ruta.`,
    );
    if (!ok) return;
    deactivateMutation.mutate(r.id);
  };

  // Manipulación del orden en detalle de ruta
  const moveCustomer = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= orderedCustomers.length) return;
    setOrderedCustomers((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
    setOrderDirty(true);
  };

  const handleDropAt = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    setOrderedCustomers((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setDragIndex(null);
    setOrderDirty(true);
  };

  const handleRemoveFromRoute = (customerId: string) => {
    setOrderedCustomers((prev) => prev.filter((c) => c.id !== customerId));
    setOrderDirty(true);
  };

  const handleAddToRoute = (c: PreventaCustomer) => {
    if (orderedCustomers.some((item) => item.id === c.id)) return;
    setOrderedCustomers((prev) => [
      ...prev,
      {
        id: c.id,
        name: c.name,
        contactName: c.contactName,
        phone: c.phone,
        address: c.address,
      },
    ]);
    setOrderDirty(true);
  };

  const handleSaveOrder = () => {
    if (!routeIdParam) return;
    saveOrderMutation.mutate({
      routeId: routeIdParam,
      customerIds: orderedCustomers.map((c) => c.id),
    });
  };

  const orderedIds = useMemo(
    () => new Set(orderedCustomers.map((c) => c.id)),
    [orderedCustomers],
  );

  const visibleRoutes = useMemo(
    () => (showInactive ? routes : routes.filter((r) => r.isActive)),
    [routes, showInactive],
  );

  // Vista de detalle de ruta (/preventa/rutas/:id)
  if (routeIdParam) {
    return (
      <div className="space-y-5 max-w-6xl mx-auto pb-10">
        <PreventaSubNav
          subtitle="Ordená los clientes en el recorrido exacto que sigue el vendedor"
          isReadOnly={isPreventaReadOnly}
        />

        <div className="bg-white rounded-xl border border-gray-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/preventa/rutas')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Volver a rutas</span>
            </button>

            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-semibold text-gray-900">
                {activeRoute?.name || 'Detalle de ruta'}
              </h2>
              {activeRoute && (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                    activeRoute.isActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-gray-100 text-gray-600 border-gray-200'
                  }`}
                >
                  {activeRoute.isActive ? 'Activa' : 'Inactiva'}
                </span>
              )}
            </div>

            {activeRoute && (
              <p className="text-[13px] text-gray-600">
                {formatVisitDays(activeRoute.visitDays)} ·{' '}
                {formatVisitFrequency(activeRoute.visitFrequency)}
                {activeRoute.visitFrequency === 'BIWEEKLY' && activeRoute.biweeklyAnchorDate
                  ? ` (primera semana: ${activeRoute.biweeklyAnchorDate})`
                  : ''}
                {activeRoute.sellerName ? ` · Vendedor: ${activeRoute.sellerName}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeRoute && !isPreventaReadOnly && (
              <button
                type="button"
                onClick={() => handleOpenEdit(activeRoute)}
                className="h-10 px-3.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PencilSimple size={14} />
                <span>Editar ruta</span>
              </button>
            )}
            {!isPreventaReadOnly && (
              <button
                type="button"
                onClick={handleSaveOrder}
                disabled={saveOrderMutation.isPending}
                className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saveOrderMutation.isPending ? (
                  <CircleNotch size={14} className="animate-spin" />
                ) : (
                  <FloppyDisk size={15} />
                )}
                <span>{orderDirty ? 'Guardar orden' : 'Guardar orden'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Columna izquierda: orden de clientes en la ruta */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-gray-200/80 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  Clientes en la ruta ({orderedCustomers.length})
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Usá subir, bajar o arrastrá las filas para definir el orden de visita.
                </p>
              </div>
              {orderDirty && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                  Cambios sin guardar
                </span>
              )}
            </div>

            {isLoadingRouteCustomers ? (
              <div className="p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
                <CircleNotch size={18} className="animate-spin" />
                <span>Cargando clientes de la ruta…</span>
              </div>
            ) : orderedCustomers.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-gray-100 text-gray-500 flex items-center justify-center mx-auto">
                  <Users size={20} />
                </div>
                <p className="text-sm font-semibold text-gray-900">
                  Esta ruta todavía no tiene clientes
                </p>
                <p className="text-xs text-gray-500">
                  Buscá clientes en el panel derecho para agregarlos y luego tocá &ldquo;Guardar
                  orden&rdquo;.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {orderedCustomers.map((c, idx) => (
                  <li
                    key={c.id}
                    draggable={!isPreventaReadOnly}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => {
                      if (!isPreventaReadOnly) e.preventDefault();
                    }}
                    onDrop={() => handleDropAt(idx)}
                    onDragEnd={() => setDragIndex(null)}
                    className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      dragIndex === idx ? 'bg-gray-50 opacity-70' : 'hover:bg-gray-50/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {!isPreventaReadOnly && (
                        <span
                          className="text-gray-400 cursor-grab active:cursor-grabbing shrink-0"
                          title="Arrastrar para reordenar"
                        >
                          <DotsSixVertical size={18} weight="bold" />
                        </span>
                      )}
                      <span className="w-7 h-7 rounded-lg bg-gray-100 text-gray-800 text-xs font-semibold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{c.name}</p>
                        <p className="text-xs text-gray-500 truncate">
                          {[c.contactName, c.phone, c.address].filter(Boolean).join(' · ') ||
                            'Sin datos adicionales'}
                        </p>
                      </div>
                    </div>

                    {!isPreventaReadOnly && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveCustomer(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Subir ${c.name}`}
                          title="Subir"
                          className="h-8 w-8 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-35 text-gray-700 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp size={14} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCustomer(idx, 1)}
                          disabled={idx === orderedCustomers.length - 1}
                          aria-label={`Bajar ${c.name}`}
                          title="Bajar"
                          className="h-8 w-8 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-35 text-gray-700 inline-flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown size={14} weight="bold" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFromRoute(c.id)}
                          aria-label={`Quitar ${c.name}`}
                          title="Quitar de la ruta"
                          className="h-8 w-8 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Columna derecha: buscador para agregar clientes */}
          {!isPreventaReadOnly && (
            <div className="lg:col-span-5 bg-white rounded-xl border border-gray-200/80 overflow-hidden self-start">
              <div className="px-5 py-3.5 border-b border-gray-100 space-y-2.5">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Agregar clientes</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Si un cliente estaba en otra ruta, al guardar pasará a esta.
                  </p>
                </div>

                <div className="relative">
                  <MagnifyingGlass
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Buscar cliente por nombre, contacto o teléfono…"
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
                  />
                </div>
              </div>

              {isLoadingAvailable ? (
                <div className="p-6 flex items-center justify-center gap-2 text-xs text-gray-500">
                  <CircleNotch size={16} className="animate-spin" />
                  <span>Buscando clientes…</span>
                </div>
              ) : (availableCustomersData?.items || []).length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-500">
                  No encontramos clientes con esa búsqueda.
                </div>
              ) : (
                <ul className="divide-y divide-gray-100 max-h-[460px] overflow-y-auto">
                  {(availableCustomersData?.items || []).map((c) => {
                    const alreadyInList = orderedIds.has(c.id);
                    return (
                      <li
                        key={c.id}
                        className="px-4 py-3 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-gray-900 truncate">{c.name}</p>
                          <p className="text-xs text-gray-500 truncate">
                            {c.route && c.route.id !== routeIdParam
                              ? `En ruta: ${c.route.name}`
                              : c.contactName || c.phone || 'Sin ruta'}
                          </p>
                        </div>

                        {alreadyInList ? (
                          <span className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-600 text-xs font-medium shrink-0">
                            Agregado
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddToRoute(c)}
                            className="h-8 px-3 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Plus size={13} weight="bold" />
                            <span>Agregar</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Modal editar ruta desde el detalle */}
        {modalOpen && (
          <RouteFormModal
            editingRoute={editingRoute}
            activeSellers={activeSellers}
            formName={formName}
            setFormName={setFormName}
            formSellerId={formSellerId}
            setFormSellerId={setFormSellerId}
            formDays={formDays}
            toggleDay={toggleDay}
            formFrequency={formFrequency}
            setFormFrequency={setFormFrequency}
            formAnchorDate={formAnchorDate}
            setFormAnchorDate={setFormAnchorDate}
            formNotes={formNotes}
            setFormNotes={setFormNotes}
            formError={formError}
            isPending={createRouteMutation.isPending || updateRouteMutation.isPending}
            onClose={() => setModalOpen(false)}
            onSubmit={handleSubmitRoute}
          />
        )}
      </div>
    );
  }

  // Vista de lista de rutas (/preventa/rutas)
  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      <PreventaSubNav
        subtitle="Organizá los días de visita, la frecuencia y el orden de clientes de cada vendedor"
        isReadOnly={isPreventaReadOnly}
      />

      <div className="bg-white rounded-xl border border-gray-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-[15px] font-semibold text-gray-900">
            Rutas de preventa ({visibleRoutes.length})
          </h2>
          <p className="text-[13px] text-gray-500">
            Tocá una ruta para ordenar sus clientes o agregar nuevas pulperías al recorrido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-gray-300 text-gray-900 focus:ring-gray-900"
            />
            <span>Ver inactivas</span>
          </label>

          {!isPreventaReadOnly && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus size={15} weight="bold" />
              <span>Nueva ruta</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200/80 overflow-hidden">
        {isLoadingRoutes ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
            <CircleNotch size={18} className="animate-spin" />
            <span>Cargando rutas…</span>
          </div>
        ) : isRoutesError ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-red-600">
              {extractPreventaApiError(routesError, 'No se pudo cargar la lista de rutas.')}
            </p>
            <button
              type="button"
              onClick={() => refetchRoutes()}
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : visibleRoutes.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center mx-auto">
              <MapPinLine size={22} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-gray-900">Todavía no creaste rutas</p>
              <p className="text-[13px] text-gray-500">
                Creá la primera ruta con sus días de visita y asignale clientes en orden.
              </p>
            </div>
            {!isPreventaReadOnly && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-800 cursor-pointer"
              >
                <Plus size={14} weight="bold" />
                <span>Crear primera ruta</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/60 text-gray-600 font-semibold">
                  <th className="py-3 px-4">Nombre</th>
                  <th className="py-3 px-4">Días</th>
                  <th className="py-3 px-4">Frecuencia</th>
                  <th className="py-3 px-4">Vendedor</th>
                  <th className="py-3 px-4 text-right">Clientes</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {visibleRoutes.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/preventa/rutas/${r.id}`)}
                        className="font-semibold text-sm text-gray-900 hover:underline text-left cursor-pointer"
                      >
                        {r.name}
                      </button>
                      {r.visitFrequency === 'BIWEEKLY' && r.biweeklyAnchorDate && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          Primera semana: {r.biweeklyAnchorDate}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-gray-800">{formatVisitDays(r.visitDays)}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {formatVisitFrequency(r.visitFrequency)}
                    </td>
                    <td className="py-3.5 px-4 text-gray-700">
                      {r.sellerName || <span className="text-gray-400">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-gray-900">
                      {r.customersCount}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                          r.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-gray-100 text-gray-600 border-gray-200'
                        }`}
                      >
                        {r.isActive ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/preventa/rutas/${r.id}`)}
                          className="h-8 px-2.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-900 cursor-pointer"
                        >
                          Ordenar clientes
                        </button>
                        {!isPreventaReadOnly && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(r)}
                              className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PencilSimple size={13} />
                              <span>Editar</span>
                            </button>
                            {r.isActive && (
                              <button
                                type="button"
                                onClick={() => handleDeactivateRoute(r)}
                                disabled={deactivateMutation.isPending}
                                className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-medium text-gray-600 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Prohibit size={13} />
                                <span>Desactivar</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <RouteFormModal
          editingRoute={editingRoute}
          activeSellers={activeSellers}
          formName={formName}
          setFormName={setFormName}
          formSellerId={formSellerId}
          setFormSellerId={setFormSellerId}
          formDays={formDays}
          toggleDay={toggleDay}
          formFrequency={formFrequency}
          setFormFrequency={setFormFrequency}
          formAnchorDate={formAnchorDate}
          setFormAnchorDate={setFormAnchorDate}
          formNotes={formNotes}
          setFormNotes={setFormNotes}
          formError={formError}
          isPending={createRouteMutation.isPending || updateRouteMutation.isPending}
          onClose={() => setModalOpen(false)}
          onSubmit={handleSubmitRoute}
        />
      )}
    </div>
  );
};

interface RouteFormModalProps {
  editingRoute: PreventaRoute | null;
  activeSellers: Array<{ id: string; name: string; email: string }>;
  formName: string;
  setFormName: (v: string) => void;
  formSellerId: string;
  setFormSellerId: (v: string) => void;
  formDays: number[];
  toggleDay: (day: number) => void;
  formFrequency: PreventaVisitFrequency;
  setFormFrequency: (v: PreventaVisitFrequency) => void;
  formAnchorDate: string;
  setFormAnchorDate: (v: string) => void;
  formNotes: string;
  setFormNotes: (v: string) => void;
  formError: string | null;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

const RouteFormModal: React.FC<RouteFormModalProps> = ({
  editingRoute,
  activeSellers,
  formName,
  setFormName,
  formSellerId,
  setFormSellerId,
  formDays,
  toggleDay,
  formFrequency,
  setFormFrequency,
  formAnchorDate,
  setFormAnchorDate,
  formNotes,
  setFormNotes,
  formError,
  isPending,
  onClose,
  onSubmit,
}) => (
  <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
    <div className="bg-white rounded-2xl w-full max-w-md border border-gray-200 shadow-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
        <div>
          <h3 className="text-[15px] font-semibold text-gray-900">
            {editingRoute ? 'Editar ruta' : 'Nueva ruta'}
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Definí los días y la frecuencia en que el vendedor visita esta zona
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
          aria-label="Cerrar"
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={onSubmit} className="p-5 space-y-4">
        {formError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
            <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div>
          <label htmlFor="route-name" className="block text-xs font-medium text-gray-700 mb-1">
            Nombre de la ruta *
          </label>
          <input
            id="route-name"
            type="text"
            maxLength={120}
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            placeholder="Ej.: Lunes norte"
            className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
            autoFocus
          />
        </div>

        <div>
          <label htmlFor="route-seller" className="block text-xs font-medium text-gray-700 mb-1">
            Vendedor *
          </label>
          <select
            id="route-seller"
            value={formSellerId}
            onChange={(e) => setFormSellerId(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900"
          >
            <option value="">Seleccioná un vendedor</option>
            {activeSellers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {activeSellers.length === 0 && (
            <p className="text-xs text-amber-700 mt-1">
              Primero creá al menos un vendedor activo en la pestaña Vendedores.
            </p>
          )}
        </div>

        <div>
          <span className="block text-xs font-medium text-gray-700 mb-1.5">Días de visita *</span>
          <div className="grid grid-cols-7 gap-1.5">
            {PREVENTA_DAYS_ORDER.map((d) => {
              const selected = formDays.includes(d.day);
              return (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => toggleDay(d.day)}
                  aria-label={d.label}
                  aria-pressed={selected}
                  title={d.label}
                  className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-gray-900 text-white border-gray-900'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {d.chip}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-500 mt-1">{formatVisitDays(formDays)}</p>
        </div>

        <div>
          <span className="block text-xs font-medium text-gray-700 mb-1.5">Frecuencia *</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'WEEKLY', label: 'Semanal' },
                { id: 'BIWEEKLY', label: 'Cada 15 días' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormFrequency(opt.id)}
                className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  formFrequency === opt.id
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {formFrequency === 'BIWEEKLY' && (
          <div>
            <label
              htmlFor="route-anchor-date"
              className="block text-xs font-medium text-gray-700 mb-1"
            >
              Primera semana de visita *
            </label>
            <input
              id="route-anchor-date"
              type="date"
              value={formAnchorDate}
              onChange={(e) => setFormAnchorDate(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900"
            />
            <p className="text-xs text-gray-500 mt-1">
              La ruta se visita esa semana y después cada 15 días.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="route-notes" className="block text-xs font-medium text-gray-700 mb-1">
            Notas (opcional)
          </label>
          <textarea
            id="route-notes"
            rows={2}
            maxLength={1000}
            value={formNotes}
            onChange={(e) => setFormNotes(e.target.value)}
            placeholder="Referencias de la zona o indicaciones…"
            className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs text-gray-900 focus:outline-none focus:border-gray-900 resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="h-10 px-4 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
          >
            {isPending && <CircleNotch size={14} className="animate-spin" />}
            <span>{editingRoute ? 'Guardar cambios' : 'Crear ruta'}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
);
