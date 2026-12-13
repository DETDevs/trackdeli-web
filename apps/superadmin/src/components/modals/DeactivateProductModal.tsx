import React, { useState, useEffect } from 'react';
import {
  Warning,
  ShieldWarning,
  WarningOctagon,
  Package,
  Motorcycle,
  CashRegister,
  Wallet,
  CalendarBlank,
} from '@phosphor-icons/react';
import { Modal } from '../ui/Modal';
import {
  useDeactivateProduct,
  BusinessProductType,
  DeactivationConflictDetails,
  getProductLabel,
} from '../../hooks/useBusinessProducts';

interface DeactivateProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  productType: BusinessProductType;
}

export const DeactivateProductModal: React.FC<DeactivateProductModalProps> = ({
  isOpen,
  onClose,
  businessId,
  businessName,
  productType,
}) => {
  const deactivateMutation = useDeactivateProduct();

  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedMessage, setBlockedMessage] = useState('');
  const [conflictDetails, setConflictDetails] = useState<DeactivationConflictDetails | null>(null);

  const [reason, setReason] = useState('');
  const [typedName, setTypedName] = useState('');

  useEffect(() => {
    if (isOpen) {
      setIsBlocked(false);
      setBlockedMessage('');
      setConflictDetails(null);
      setReason('');
      setTypedName('');
    }
  }, [isOpen]);

  const isDelivery = productType === 'DELIVERY';
  const isPos = productType === 'POS';
  const isCartera = productType === 'CARTERA_COBRO';
  const isCitas = productType === 'CITAS';
  const isCobros = productType === 'COBROS';
  const label = getProductLabel(productType);

  const isNameMatch = typedName.trim() === businessName.trim();

  const handleStandardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deactivateMutation.isPending) return;

    try {
      await deactivateMutation.mutateAsync({
        businessId,
        productType,
        force: false,
        reason: reason.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      if (err.response?.status === 409) {
        setIsBlocked(true);
        setBlockedMessage(
          err.response.data?.message ||
            `No se puede desactivar ${label} porque tiene operaciones activas en curso.`
        );
        setConflictDetails(err.response.data?.details || null);
      } else {
      }
    }
  };

  const handleForcedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isNameMatch || deactivateMutation.isPending) return;

    try {
      await deactivateMutation.mutateAsync({
        businessId,
        productType,
        force: true,
        reason: reason.trim() || undefined,
      });
      onClose();
    } catch {
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isBlocked ? `Desactivación Bloqueada — ${label}` : `¿Desactivar ${label}?`}
      subtitle={
        isBlocked
          ? 'Operaciones activas en curso detectadas por el sistema'
          : `Confirma la desactivación del producto para ${businessName}`
      }
      maxWidth="max-w-md"
    >
      {!isBlocked ? (
        <form onSubmit={handleStandardSubmit} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200">
              <Warning size={17} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
              <span>Vas a pausar el servicio de {label}</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-amber-800/90 dark:text-amber-200 pl-1 leading-relaxed">
              {isDelivery ? (
                <>
                  <li>El negocio no podrá emitir nuevas órdenes de despacho.</li>
                  <li>Los repartidores dejarán de recibir pedidos de este negocio.</li>
                  <li>Se verificará que no existan pedidos ni despachos activos.</li>
                </>
              ) : isPos ? (
                <>
                  <li>No se permitirá iniciar sesión en terminales POS de este negocio.</li>
                  <li>Se verificará que todas las cajas registradoras estén cerradas.</li>
                  <li>El catálogo y mesas quedarán congelados para venta.</li>
                </>
              ) : isCartera ? (
                <>
                  <li>No se permitirá registrar nuevas ventas a crédito (fiar a clientes).</li>
                  <li>Se verificará que no existan cuentas por cobrar con saldo pendiente.</li>
                  <li>El historial de créditos y abonos existentes se mantendrá solo para consulta.</li>
                </>
              ) : isCitas ? (
                <>
                  <li>No se permitirá agendar nuevas citas ni acceder a la página de reservas.</li>
                  <li>Se verificará que no existan citas pendientes o confirmadas programadas para el futuro.</li>
                  <li>El historial de citas pasadas se conservará intacto para consulta y reportes.</li>
                </>
              ) : isCobros ? (
                <>
                  <li>El negocio perderá el acceso al módulo NEXOL Cobros en el panel web y escritorio.</li>
                  <li>Los alumnos, cargos y recibos existentes se conservarán intactos en el sistema.</li>
                </>
              ) : null}
            </ul>
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Motivo de desactivación (opcional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej: Solicitud de suspensión temporal / Cambio de plan"
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-nx-ink"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-nx-border-strong text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={deactivateMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50 transition-colors shadow-2xs"
            >
              <Warning size={14} />
              <span>{deactivateMutation.isPending ? 'Verificando...' : 'Desactivar Producto'}</span>
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleForcedSubmit} className="space-y-4">
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-900 dark:text-red-200 space-y-3">
            <div className="flex items-start gap-2.5">
              <WarningOctagon size={20} weight="fill" className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-red-800 dark:text-red-200 text-xs">
                  Acción bloqueada: existen operaciones en curso
                </p>
                <p className="text-xs text-red-700 dark:text-red-400 mt-1 leading-relaxed">
                  {blockedMessage}
                </p>
              </div>
            </div>

            {conflictDetails && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {conflictDetails.activeOrders !== undefined && (
                  <div className="bg-nx-surface/80 p-2 rounded-lg border border-red-100 dark:border-red-800/60 flex items-center gap-2">
                    <Package size={16} className="text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-xs text-nx-ink-2 uppercase font-semibold">Pedidos Activos</p>
                      <p className="text-xs font-semibold text-nx-ink">
                        {conflictDetails.activeOrders}
                      </p>
                    </div>
                  </div>
                )}

                {conflictDetails.activeDispatches !== undefined && (
                  <div className="bg-nx-surface/80 p-2 rounded-lg border border-red-100 dark:border-red-800/60 flex items-center gap-2">
                    <Motorcycle size={16} className="text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-xs text-nx-ink-2 uppercase font-semibold">Despachos</p>
                      <p className="text-xs font-semibold text-nx-ink">
                        {conflictDetails.activeDispatches}
                      </p>
                    </div>
                  </div>
                )}

                {conflictDetails.openCashRegisters !== undefined && (
                  <div className="bg-nx-surface/80 p-2 rounded-lg border border-red-100 dark:border-red-800/60 flex items-center gap-2 col-span-2">
                    <CashRegister size={16} className="text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-xs text-nx-ink-2 uppercase font-semibold">Cajas Abiertas</p>
                      <p className="text-xs font-semibold text-nx-ink">
                        {conflictDetails.openCashRegisters} caja(s) sin cerrar
                      </p>
                    </div>
                  </div>
                )}

                {conflictDetails.pendingCreditAccounts !== undefined && (
                  <div className="bg-nx-surface/80 p-2 rounded-lg border border-red-100 dark:border-red-800/60 flex items-center gap-2 col-span-2">
                    <Wallet size={16} className="text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-xs text-nx-ink-2 uppercase font-semibold">Cuentas por Cobrar Pendientes</p>
                      <p className="text-xs font-semibold text-nx-ink">
                        {conflictDetails.pendingCreditAccounts} cuenta(s) con saldo pendiente
                      </p>
                    </div>
                  </div>
                )}

                {conflictDetails.pendingAppointments !== undefined && (
                  <div className="bg-nx-surface/80 p-2 rounded-lg border border-red-100 dark:border-red-800/60 flex items-center gap-2 col-span-2">
                    <CalendarBlank size={16} className="text-red-600 dark:text-red-400" />
                    <div>
                      <p className="text-xs text-nx-ink-2 uppercase font-semibold">Citas Futuras Pendientes</p>
                      <p className="text-xs font-semibold text-nx-ink">
                        {conflictDetails.pendingAppointments} cita(s) pendiente(s) o confirmada(s)
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="text-xs text-red-800/90 dark:text-red-200 pt-1 border-t border-red-200/60 dark:border-red-800/60 space-y-1">
              <p className="font-semibold text-red-900 dark:text-red-200">Si confirmas la desactivación forzada:</p>
              <ul className="list-disc list-inside space-y-0.5 pl-0.5">
                {isDelivery ? (
                  <>
                    <li>Los pedidos en curso continuarán normalmente su entrega.</li>
                    <li>No se podrán crear nuevos pedidos para este negocio.</li>
                  </>
                ) : isPos ? (
                  <>
                    <li>Las cajas abiertas NO se cerrarán automáticamente y deberán cuadrarse manualmente.</li>
                    <li>Los cajeros no podrán continuar cobrando ventas.</li>
                  </>
                ) : isCartera ? (
                  <>
                    <li>Las cuentas con saldo pendiente quedarán congeladas y no podrán recibir abonos vía POS.</li>
                    <li>El comercio deberá gestionar la cobranza pendiente de forma externa.</li>
                  </>
                ) : isCitas ? (
                  <>
                    <li>Las citas pendientes o confirmadas NO se cancelarán automáticamente pero el portal quedará bloqueado.</li>
                    <li>Los clientes no podrán reagendar ni gestionar sus citas existentes en línea.</li>
                  </>
                ) : isCobros ? (
                  <>
                    <li>El acceso a NEXOL Cobros quedará bloqueado de inmediato para todos los usuarios.</li>
                  </>
                ) : null}
              </ul>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-nx-ink-2 mb-1">
              Para confirmar forzado, escribe:{' '}
              <span className="font-semibold text-nx-ink select-all bg-nx-surface-2 px-1.5 py-0.5 rounded">
                {businessName}
              </span>
            </label>
            <input
              type="text"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder={`Escribe "${businessName}" exactamente`}
              autoFocus
              required
              className="w-full h-10 px-3 rounded-lg border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-nx-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-nx-border-strong text-xs font-medium text-nx-ink-2 hover:bg-nx-surface-2 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!isNameMatch || deactivateMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs"
            >
              <ShieldWarning size={15} />
              <span>
                {deactivateMutation.isPending ? 'Desactivando...' : 'Confirmar Forzado'}
              </span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
