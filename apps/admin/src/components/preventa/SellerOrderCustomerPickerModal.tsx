import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  X,
  MagnifyingGlass,
  CircleNotch,
  Plus,
  CaretRight,
  MapPinLine,
  WarningCircle,
} from '@phosphor-icons/react';
import { getPreventaCustomers, type PreventaCustomer } from 'api-client';
import type { SellerCustomerViewModel } from './SellerCustomerDetailSheet';
import { formatCordobas } from '../../utils/preventaFormatters';

interface SellerOrderCustomerPickerModalProps {
  isOpen: boolean;
  businessId: string;
  isOnline: boolean;
  todayCustomers: Array<SellerCustomerViewModel & { routeName?: string | null }>;
  allowCreateCustomer: boolean;
  onClose: () => void;
  onSelectCustomer: (customerId: string) => void;
  onCreateCustomer: () => void;
}

interface PickerCustomerRow {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  address: string | null;
  reference: string | null;
  routeName: string | null;
  isToday: boolean;
  balance: number | null;
  overdueCount: number;
}

export const SellerOrderCustomerPickerModal: React.FC<SellerOrderCustomerPickerModalProps> = ({
  isOpen,
  businessId,
  isOnline,
  todayCustomers,
  allowCreateCustomer,
  onClose,
  onSelectCustomer,
  onCreateCustomer,
}) => {
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (isOpen) {
      setSearch('');
    }
  }, [isOpen]);

  const { data: allCustomersData, isLoading } = useQuery({
    queryKey: ['preventa', 'seller-all-customers', businessId],
    queryFn: () => getPreventaCustomers({ limit: 100 }),
    enabled: Boolean(isOpen && businessId && isOnline),
    staleTime: 15000,
    retry: false,
  });

  const mergedList = useMemo<PickerCustomerRow[]>(() => {
    const todayIds = new Set(todayCustomers.map((c) => c.id));
    const map = new Map<string, PickerCustomerRow>();

    // Primero los clientes de la ruta de hoy (en su orden de visita)
    for (const tc of todayCustomers) {
      map.set(tc.id, {
        id: tc.id,
        name: tc.name,
        contactName: tc.contactName,
        phone: tc.phone,
        address: tc.address,
        reference: tc.reference,
        routeName: tc.routeName ?? null,
        isToday: true,
        balance: tc.creditSummary ? tc.creditSummary.balance : null,
        overdueCount: tc.creditSummary?.overdueCount ?? 0,
      });
    }

    // Luego todos los demás clientes asignados al vendedor
    const apiItems: PreventaCustomer[] = allCustomersData?.items || [];
    for (const c of apiItems) {
      if (map.has(c.id)) continue;
      map.set(c.id, {
        id: c.id,
        name: c.name,
        contactName: c.contactName,
        phone: c.phone,
        address: c.address || c.lastAddressText,
        reference: c.reference || c.deliveryReference,
        routeName: c.route?.name ?? null,
        isToday: todayIds.has(c.id),
        balance: c.creditSummary ? c.creditSummary.balance : null,
        overdueCount: c.creditSummary?.overdueCount ?? 0,
      });
    }

    const q = search.trim().toLowerCase();
    const allRows = Array.from(map.values());
    if (!q) return allRows;
    return allRows.filter((row) => {
      const haystack = [row.name, row.contactName, row.phone, row.address, row.reference, row.routeName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [todayCustomers, allCustomersData?.items, search]);

  const todayRows = useMemo(() => mergedList.filter((r) => r.isToday), [mergedList]);
  const otherRows = useMemo(() => mergedList.filter((r) => !r.isToday), [mergedList]);

  if (!isOpen) return null;

  const renderCustomerRow = (row: PickerCustomerRow) => (
    <button
      key={row.id}
      type="button"
      onClick={() => onSelectCustomer(row.id)}
      className="w-full text-left bg-nx-surface rounded-2xl border border-nx-border p-3.5 hover:border-nx-border-strong active:bg-nx-surface-2 transition-colors cursor-pointer flex items-start justify-between gap-2.5 min-h-[56px]"
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-sm font-semibold text-nx-ink leading-snug">{row.name}</p>
          {row.isToday && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60">
              Hoy
            </span>
          )}
        </div>
        {row.contactName && <p className="text-xs text-nx-ink-2 truncate">{row.contactName}</p>}
        {(row.address || row.reference || row.routeName) && (
          <p className="text-xs text-nx-ink-2 truncate">
            {row.routeName ? `${row.routeName} · ` : ''}
            {row.address || row.reference || ''}
          </p>
        )}
        {row.balance !== null && (
          <div className="flex items-center gap-2 flex-wrap pt-0.5">
            <span className="text-xs font-medium text-nx-ink-2">
              Saldo: {formatCordobas(row.balance)}
            </span>
            {row.overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                <WarningCircle size={12} weight="fill" />
                <span>
                  {row.overdueCount} vencida{row.overdueCount === 1 ? '' : 's'}
                </span>
              </span>
            )}
          </div>
        )}
      </div>
      <CaretRight size={16} className="text-nx-ink-3 shrink-0 mt-1" />
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Elegir cliente para nuevo pedido"
    >
      <div className="bg-nx-bg w-full sm:max-w-md h-[88dvh] sm:h-auto sm:max-h-[85dvh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* Cabecera */}
        <div className="bg-nx-surface px-4 py-3.5 border-b border-nx-border-strong flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-semibold text-nx-ink">Nuevo pedido</h2>
            <p className="text-xs text-nx-ink-2 mt-0.5">
              Tocá una pulpería o cliente para empezar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador de clientes"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Buscador y acción Cliente nuevo */}
        <div className="bg-nx-surface px-4 py-3 border-b border-nx-border space-y-2.5 shrink-0">
          <div className="relative">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, contacto o teléfono…"
              aria-label="Buscar cliente para nuevo pedido"
              autoFocus
              className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-nx-border-strong bg-nx-surface-2 focus:bg-nx-surface text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-nx-ink-3 hover:text-nx-ink cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {allowCreateCustomer && (
            <button
              type="button"
              onClick={onCreateCustomer}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} weight="bold" />
              <span>Cliente nuevo</span>
            </button>
          )}
        </div>

        {/* Lista de clientes */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {isLoading && mergedList.length === 0 ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-8 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
              <CircleNotch size={16} className="animate-spin" />
              <span>Cargando tus clientes…</span>
            </div>
          ) : mergedList.length === 0 ? (
            <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-6 text-center space-y-2">
              <MapPinLine size={24} className="text-nx-ink-3 mx-auto" />
              <p className="text-sm font-medium text-nx-ink">
                {search.trim()
                  ? 'No encontramos clientes tuyos con ese dato.'
                  : 'Todavía no tenés clientes asignados.'}
              </p>
              {allowCreateCustomer && (
                <p className="text-xs text-nx-ink-2">
                  Podés tocar &ldquo;Cliente nuevo&rdquo; arriba para registrarlo ahora mismo.
                </p>
              )}
            </div>
          ) : (
            <>
              {todayRows.length > 0 && (
                <section className="space-y-2">
                  <p className="text-xs font-semibold text-nx-ink-2 px-1">
                    En tu ruta de hoy ({todayRows.length})
                  </p>
                  <div className="space-y-2">{todayRows.map(renderCustomerRow)}</div>
                </section>
              )}

              {otherRows.length > 0 && (
                <section className="space-y-2">
                  <p className="text-xs font-semibold text-nx-ink-2 px-1">
                    {todayRows.length > 0
                      ? `Otros clientes tuyos (${otherRows.length})`
                      : `Tus clientes (${otherRows.length})`}
                  </p>
                  <div className="space-y-2">{otherRows.map(renderCustomerRow)}</div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
