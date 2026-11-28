import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Gear,
  Info,
  WarningCircle,
  CircleNotch,
  FloppyDisk,
} from '@phosphor-icons/react';
import {
  getPreventaSettings,
  updatePreventaSettings,
  type PreventaCreditPolicy,
  type UpdatePreventaSettingsDto,
} from 'api-client';
import toast from 'react-hot-toast';
import { usePosWebAccess } from '../../hooks/usePosWebAccess';

function extractApiError(err: any, fallback: string): string {
  const raw = err?.response?.data?.message;
  if (Array.isArray(raw)) return raw.join('. ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  return fallback;
}

const SwitchRow: React.FC<{
  label: string;
  tooltip: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, tooltip, checked, disabled, onChange }) => (
  <div className="py-4 flex items-start justify-between gap-4">
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        <span className="text-sm font-semibold text-gray-900">{label}</span>
        <span
          title={tooltip}
          className="text-gray-400 hover:text-gray-700 cursor-help inline-flex items-center"
          aria-label={tooltip}
        >
          <Info size={15} />
        </span>
      </div>
      <p className="text-[13px] text-gray-500 mt-0.5">{tooltip}</p>
    </div>

    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-emerald-600' : 'bg-gray-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-2xs transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const PreventaSettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { isPreventaReadOnly } = usePosWebAccess();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['preventa', 'settings'],
    queryFn: () => getPreventaSettings(),
    staleTime: 15000,
  });

  const [defaultDeliveryDaysOffset, setDefaultDeliveryDaysOffset] = useState('2');
  const [allowSellerPriceEdit, setAllowSellerPriceEdit] = useState(false);
  const [allowSellerDiscounts, setAllowSellerDiscounts] = useState(false);
  const [creditPolicyOnOverdue, setCreditPolicyOnOverdue] =
    useState<PreventaCreditPolicy>('WARN');
  const [creditPolicyOnLimitExceeded, setCreditPolicyOnLimitExceeded] =
    useState<PreventaCreditPolicy>('WARN');
  const [allowSellerCreditPayments, setAllowSellerCreditPayments] = useState(false);
  const [allowSellerCreateCustomers, setAllowSellerCreateCustomers] = useState(true);
  const [requireGpsOnVisit, setRequireGpsOnVisit] = useState(false);
  const [allowCreditDeliveryWithoutShift, setAllowCreditDeliveryWithoutShift] =
    useState(true);
  const [preorderNumberPrefix, setPreorderNumberPrefix] = useState('PV');
  const [reservationExpireDays, setReservationExpireDays] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setDefaultDeliveryDaysOffset(String(data.defaultDeliveryDaysOffset ?? 2));
    setAllowSellerPriceEdit(Boolean(data.allowSellerPriceEdit));
    setAllowSellerDiscounts(Boolean(data.allowSellerDiscounts));
    setCreditPolicyOnOverdue(data.creditPolicyOnOverdue === 'BLOCK' ? 'BLOCK' : 'WARN');
    setCreditPolicyOnLimitExceeded(
      data.creditPolicyOnLimitExceeded === 'BLOCK' ? 'BLOCK' : 'WARN',
    );
    setAllowSellerCreditPayments(Boolean(data.allowSellerCreditPayments));
    setAllowSellerCreateCustomers(data.allowSellerCreateCustomers !== false);
    setRequireGpsOnVisit(Boolean(data.requireGpsOnVisit));
    setAllowCreditDeliveryWithoutShift(data.allowCreditDeliveryWithoutShift !== false);
    setPreorderNumberPrefix(data.preorderNumberPrefix || 'PV');
    setReservationExpireDays(
      data.reservationExpireDays !== null && data.reservationExpireDays !== undefined
        ? String(data.reservationExpireDays)
        : '',
    );
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (dto: UpdatePreventaSettingsDto) => updatePreventaSettings(dto),
    onSuccess: (updated) => {
      queryClient.setQueryData(['preventa', 'settings'], updated);
      setFormError(null);
      toast.success('Configuración de preventa guardada');
    },
    onError: (err: any) => {
      const msg = extractApiError(err, 'No se pudo guardar la configuración.');
      setFormError(msg);
      toast.error(msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreventaReadOnly) return;
    setFormError(null);

    const parsedDays = parseInt(defaultDeliveryDaysOffset, 10);
    if (isNaN(parsedDays) || parsedDays < 0 || parsedDays > 60) {
      setFormError('Los días para la entrega sugerida deben estar entre 0 y 60.');
      return;
    }

    const cleanPrefix = preorderNumberPrefix.trim().toUpperCase();
    if (!cleanPrefix || cleanPrefix.length > 10) {
      setFormError('El prefijo de los pedidos es obligatorio y puede tener hasta 10 caracteres.');
      return;
    }

    let parsedExpire: number | null = null;
    if (reservationExpireDays.trim() !== '') {
      const n = parseInt(reservationExpireDays, 10);
      if (isNaN(n) || n < 1 || n > 365) {
        setFormError('Los días de vencimiento de reserva deben estar entre 1 y 365.');
        return;
      }
      parsedExpire = n;
    }

    saveMutation.mutate({
      defaultDeliveryDaysOffset: parsedDays,
      allowSellerPriceEdit,
      allowSellerDiscounts,
      creditPolicyOnOverdue,
      creditPolicyOnLimitExceeded,
      allowSellerCreditPayments,
      allowSellerCreateCustomers,
      requireGpsOnVisit,
      allowCreditDeliveryWithoutShift,
      preorderNumberPrefix: cleanPrefix,
      reservationExpireDays: parsedExpire,
    });
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto pb-10">
      {/* Encabezado y subnavegación */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-gray-900 leading-tight">
            Preventa
          </h1>
          <p className="text-[13px] text-gray-500 mt-0.5">
            Configurá las reglas para vendedores, créditos y entregas de pedidos en ruta
          </p>
        </div>

        <div className="inline-flex items-center gap-1 bg-gray-100 p-1 rounded-xl border border-gray-200/80 self-start sm:self-auto">
          <NavLink
            to="/preventa/vendedores"
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900'
              }`
            }
          >
            <Users size={15} />
            <span>Vendedores</span>
          </NavLink>
          <NavLink
            to="/preventa/configuracion"
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                isActive
                  ? 'bg-white text-gray-900 shadow-2xs border border-gray-200/80'
                  : 'text-gray-600 hover:text-gray-900'
              }`
            }
          >
            <Gear size={15} />
            <span>Configuración</span>
          </NavLink>
        </div>
      </div>

      {/* Aviso de solo lectura cuando Preventa está vencido */}
      {isPreventaReadOnly && (
        <div
          role="status"
          className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2.5 text-xs"
        >
          <WarningCircle size={18} weight="fill" className="text-amber-600 shrink-0 mt-0.5" />
          <p className="font-medium leading-relaxed">
            El módulo de preventa está vencido. Podés ver tu información, pero no hacer cambios.
          </p>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-xl border border-gray-200/80 p-10 flex items-center justify-center gap-2 text-xs text-gray-500">
          <CircleNotch size={18} className="animate-spin" />
          <span>Cargando configuración de preventa…</span>
        </div>
      ) : isError ? (
        <div className="bg-white rounded-xl border border-gray-200/80 p-6 text-center space-y-2">
          <p className="text-xs text-red-600">
            {extractApiError(error, 'No se pudo cargar la configuración de preventa.')}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Bloque 1: Pedidos y numeración */}
          <div className="bg-white rounded-xl border border-gray-200/80 p-5 space-y-4">
            <div>
              <h2 className="text-[15px] font-semibold text-gray-900">
                Pedidos y entregas
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                Plazo sugerido de entrega, numeración y reservas de stock
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-gray-100">
              <div>
                <label
                  htmlFor="preventa-delivery-days"
                  className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 mb-1.5"
                >
                  <span>Días para la entrega sugerida</span>
                  <span
                    title="Cantidad de días que se suman a la fecha del pedido para sugerir la entrega."
                    className="text-gray-400 hover:text-gray-700 cursor-help"
                  >
                    <Info size={14} />
                  </span>
                </label>
                <input
                  id="preventa-delivery-days"
                  type="number"
                  min={0}
                  max={60}
                  disabled={isPreventaReadOnly}
                  value={defaultDeliveryDaysOffset}
                  onChange={(e) => setDefaultDeliveryDaysOffset(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900 disabled:bg-gray-50 disabled:text-gray-500"
                />
                <p className="text-xs text-gray-500 mt-1">Por defecto 2 días después.</p>
              </div>

              <div>
                <label
                  htmlFor="preventa-prefix"
                  className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 mb-1.5"
                >
                  <span>Prefijo de los pedidos</span>
                  <span
                    title="Texto corto que antecede al número consecutivo de cada pedido de preventa."
                    className="text-gray-400 hover:text-gray-700 cursor-help"
                  >
                    <Info size={14} />
                  </span>
                </label>
                <input
                  id="preventa-prefix"
                  type="text"
                  maxLength={10}
                  disabled={isPreventaReadOnly}
                  value={preorderNumberPrefix}
                  onChange={(e) => setPreorderNumberPrefix(e.target.value.toUpperCase())}
                  placeholder="PV"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 font-mono bg-white focus:outline-none focus:border-gray-900 disabled:bg-gray-50 disabled:text-gray-500"
                />
                <p className="text-xs text-gray-500 mt-1">Ejemplo: {preorderNumberPrefix || 'PV'}-0001.</p>
              </div>

              <div>
                <label
                  htmlFor="preventa-expire-days"
                  className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 mb-1.5"
                >
                  <span>Vencimiento de reserva (días)</span>
                  <span
                    title="Días máximos que se mantiene reservado el stock de un pedido pendiente antes de liberarlo."
                    className="text-gray-400 hover:text-gray-700 cursor-help"
                  >
                    <Info size={14} />
                  </span>
                </label>
                <input
                  id="preventa-expire-days"
                  type="number"
                  min={1}
                  max={365}
                  disabled={isPreventaReadOnly}
                  value={reservationExpireDays}
                  onChange={(e) => setReservationExpireDays(e.target.value)}
                  placeholder="Sin vencimiento"
                  className="w-full h-10 px-3 rounded-xl border border-gray-200 text-xs text-gray-900 bg-white focus:outline-none focus:border-gray-900 disabled:bg-gray-50 disabled:text-gray-500"
                />
                <p className="text-xs text-gray-500 mt-1">Opcional; dejalo vacío para no vencer.</p>
              </div>
            </div>
          </div>

          {/* Bloque 2: Políticas de crédito */}
          <div className="bg-white rounded-xl border border-gray-200/80 p-5 space-y-4">
            <div>
              <h2 className="text-[15px] font-semibold text-gray-900">
                Reglas de crédito en ruta
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                Qué hacer cuando un cliente tiene mora o supera su límite de crédito
              </p>
            </div>

            <div className="divide-y divide-gray-100 border-t border-gray-100">
              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-900">
                      Si el cliente tiene facturas vencidas
                    </span>
                    <span
                      title="Define si solo se advierte al vendedor o si se bloquea levantar pedidos a crédito con facturas vencidas."
                      className="text-gray-400 hover:text-gray-700 cursor-help"
                    >
                      <Info size={15} />
                    </span>
                  </div>
                  <p className="text-[13px] text-gray-500 mt-0.5">
                    Aplica cuando el vendedor elige condición a crédito para un cliente con mora.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 shrink-0">
                  {(
                    [
                      { id: 'WARN', label: 'Avisar' },
                      { id: 'BLOCK', label: 'No dejar levantar a crédito' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isPreventaReadOnly}
                      onClick={() => setCreditPolicyOnOverdue(opt.id)}
                      className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                        creditPolicyOnOverdue === opt.id
                          ? 'bg-gray-100 text-gray-900 border-gray-400'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-gray-900">
                      Si el pedido pasa el límite de crédito
                    </span>
                    <span
                      title="Define si se muestra una advertencia o se bloquea confirmar a crédito al superar el límite asignado."
                      className="text-gray-400 hover:text-gray-700 cursor-help"
                    >
                      <Info size={15} />
                    </span>
                  </div>
                  <p className="text-[13px] text-gray-500 mt-0.5">
                    Controla qué ocurre si deuda actual más este pedido supera el límite del cliente.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 shrink-0">
                  {(
                    [
                      { id: 'WARN', label: 'Avisar' },
                      { id: 'BLOCK', label: 'No dejar levantar a crédito' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isPreventaReadOnly}
                      onClick={() => setCreditPolicyOnLimitExceeded(opt.id)}
                      className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                        creditPolicyOnLimitExceeded === opt.id
                          ? 'bg-gray-100 text-gray-900 border-gray-400'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bloque 3: Permisos del vendedor y operación */}
          <div className="bg-white rounded-xl border border-gray-200/80 p-5 space-y-2">
            <div className="pb-2">
              <h2 className="text-[15px] font-semibold text-gray-900">
                Permisos del vendedor y entregas
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                Definí qué puede hacer el vendedor en la calle y cómo se entregan pedidos a crédito
              </p>
            </div>

            <div className="divide-y divide-gray-100 border-t border-gray-100">
              <SwitchRow
                label="El vendedor puede cambiar precios"
                tooltip="Permite editar el precio unitario de un producto al levantar el pedido."
                checked={allowSellerPriceEdit}
                disabled={isPreventaReadOnly}
                onChange={setAllowSellerPriceEdit}
              />
              <SwitchRow
                label="El vendedor puede dar descuentos"
                tooltip="Habilita al vendedor a aplicar descuentos manuales sobre el pedido."
                checked={allowSellerDiscounts}
                disabled={isPreventaReadOnly}
                onChange={setAllowSellerDiscounts}
              />
              <SwitchRow
                label="El vendedor puede recibir abonos"
                tooltip="Permite que el vendedor registre abonos de cuentas por cobrar durante la visita."
                checked={allowSellerCreditPayments}
                disabled={isPreventaReadOnly}
                onChange={setAllowSellerCreditPayments}
              />
              <SwitchRow
                label="El vendedor puede crear clientes nuevos"
                tooltip="Permite dar de alta pulperías nuevas en la calle (sin tocar crédito ni límite)."
                checked={allowSellerCreateCustomers}
                disabled={isPreventaReadOnly}
                onChange={setAllowSellerCreateCustomers}
              />
              <SwitchRow
                label="Pedir ubicación en cada visita"
                tooltip="Solicita la ubicación GPS del teléfono al registrar visitas o pedidos."
                checked={requireGpsOnVisit}
                disabled={isPreventaReadOnly}
                onChange={setRequireGpsOnVisit}
              />
              <SwitchRow
                label="Entregar pedidos a crédito sin caja abierta"
                tooltip="Permite convertir en venta entregas a crédito aunque no haya turno de caja abierto."
                checked={allowCreditDeliveryWithoutShift}
                disabled={isPreventaReadOnly}
                onChange={setAllowCreditDeliveryWithoutShift}
              />
            </div>
          </div>

          {!isPreventaReadOnly && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {saveMutation.isPending ? (
                  <CircleNotch size={15} className="animate-spin" />
                ) : (
                  <FloppyDisk size={15} />
                )}
                <span>{saveMutation.isPending ? 'Guardando…' : 'Guardar cambios'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
