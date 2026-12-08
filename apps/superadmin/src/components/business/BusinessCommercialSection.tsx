import React, { useState } from 'react';
import {
  Handshake,
  Plus,
  PencilSimple,
  WarningOctagon,
  Paperclip,
  Wrench,
  Check,
  X,
} from '@phosphor-icons/react';
import { Badge, BadgeVariant } from '../ui/Badge';
import { StatCard } from '../ui/StatCard';
import {
  CommercialEquipment,
  CommercialInstallmentStatus,
  EQUIPMENT_STATUS_LABELS,
  EQUIPMENT_TYPE_LABELS,
  PAYMENT_KIND_LABELS,
  useAccountStatement,
  useSaveCommercialEquipment,
} from '../../hooks/useCommercial';
import { formatCurrency, formatDateShort } from '../../utils/format';
import { CommercialAgreementModal } from '../modals/CommercialAgreementModal';
import { CommercialPaymentModal } from '../modals/CommercialPaymentModal';
import { VoidCommercialPaymentModal } from '../modals/VoidCommercialPaymentModal';
import { CommercialEquipmentModal } from '../modals/CommercialEquipmentModal';

interface Props {
  businessId: string;
  businessName: string;
}

const INSTALLMENT_BADGE: Record<CommercialInstallmentStatus, { label: string; variant: BadgeVariant }> = {
  PAGADA: { label: 'Pagada', variant: 'success' },
  PARCIAL: { label: 'Parcial', variant: 'warning' },
  PENDIENTE: { label: 'Pendiente', variant: 'neutral' },
  VENCIDA: { label: 'Vencida', variant: 'danger' },
};

const METHOD_LABELS: Record<string, string> = {
  TRANSFERENCIA: 'Transferencia',
  EFECTIVO: 'Efectivo',
  PAYPAL: 'PayPal',
  BINANCE: 'Binance',
  ALTA_INICIAL: 'Alta inicial',
  AUTOMATICO: 'Automático',
  OTRO: 'Otro',
};

const btnSecondary =
  'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-nx-ink-2 bg-nx-surface border border-nx-border-strong hover:bg-nx-surface-2 transition-colors cursor-pointer whitespace-nowrap';

export const BusinessCommercialSection: React.FC<Props> = ({ businessId, businessName }) => {
  const { data: statement, isLoading, isError } = useAccountStatement(businessId);

  const [agreementOpen, setAgreementOpen] = useState(false);
  const [paymentModalState, setPaymentModalState] = useState<{
    open: boolean;
    initialKind?: any;
    initialInstallmentId?: string;
  }>({ open: false });
  const [voidTarget, setVoidTarget] = useState<any | null>(null);
  const [equipmentModal, setEquipmentModal] = useState<{ open: boolean; item: CommercialEquipment | null }>({
    open: false,
    item: null,
  });

  // Edición inline de número de serie
  const [editingSerialId, setEditingSerialId] = useState<string | null>(null);
  const [serialInput, setSerialInput] = useState('');
  const saveEquipmentMutation = useSaveCommercialEquipment(businessId);

  const handleStartEditSerial = (eq: CommercialEquipment) => {
    setEditingSerialId(eq.id);
    setSerialInput(eq.serialNumber || '');
  };

  const handleSaveSerial = (eq: CommercialEquipment) => {
    saveEquipmentMutation.mutate(
      {
        equipmentId: eq.id,
        input: {
          equipmentType: eq.equipmentType,
          brand: eq.brand,
          model: eq.model,
          serialNumber: serialInput.trim(),
          status: eq.status,
          price: eq.price ?? undefined,
        },
      },
      {
        onSuccess: () => setEditingSerialId(null),
      }
    );
  };

  const header = (actions?: React.ReactNode) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nx-border">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
          <Handshake size={18} weight="duotone" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-nx-ink">Cuenta del cliente</h3>
          <p className="text-xs text-nx-ink-2">Forma de venta, estado de pagos, cuotas y equipos entregados</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );

  if (isLoading) {
    return (
      <div className="bg-nx-surface rounded-xl border border-nx-border p-4 sm:p-6 shadow-2xs space-y-4">
        {header()}
        <p className="text-xs text-nx-ink-2">Cargando estado de cuenta del cliente…</p>
      </div>
    );
  }

  if (isError || !statement) {
    return (
      <div className="bg-nx-surface rounded-xl border border-nx-border p-4 sm:p-6 shadow-2xs space-y-4">
        {header()}
        <p className="text-xs text-rose-700 dark:text-rose-400">No se pudo cargar el estado de cuenta.</p>
      </div>
    );
  }

  const isMembership = statement.saleModality === 'MEMBRESIA';
  const isCredit = statement.paymentType === 'CREDITO';
  const m = statement.maintenance;
  const isBlocked = statement.billingStatus?.isBlocked || statement.billingStatus?.isCommercialBlocked;
  const installments = statement.installments || [];
  const pendingInstallments = statement.upcomingInstallments || [];
  const payments = statement.payments || [];
  const equipment = statement.equipment || [];

  const maintenanceText =
    m.status === 'INCLUIDO' && m.includedUntil
      ? `Incluido hasta el ${formatDateShort(m.includedUntil)}`
      : m.status === 'EN_COBRO'
      ? `Próximo cobro: C$ ${m.monthlyAmount || 555} NIO al mes`
      : 'No aplica';

  const saleModalityDisplay =
    statement.saleModality === 'MEMBRESIA'
      ? 'Membresía mensual'
      : statement.saleModality === 'SOLO_SISTEMA'
      ? 'Solo sistema (pago único)'
      : statement.saleModality === 'COMBO_COMPLETO'
      ? 'Combo completo'
      : statement.saleModality === 'COMBO_PARCIAL'
      ? 'Combo parcial'
      : statement.saleModality;

  return (
    <div className="bg-nx-surface rounded-xl border border-nx-border p-4 sm:p-6 shadow-2xs space-y-5">
      {header(
        <>
          {statement.agreementId && (
            <button
              type="button"
              onClick={() => setAgreementOpen(true)}
              className={btnSecondary}
            >
              <PencilSimple size={14} />
              <span>Editar acuerdo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPaymentModalState({ open: true })}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-white bg-purple-700 hover:bg-purple-800 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
          >
            <Plus size={14} weight="bold" />
            <span>Registrar pago</span>
          </button>
        </>
      )}

      {/* Alerta de bloqueo comercial o vencimiento */}
      {isBlocked && (
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200">
          <WarningOctagon size={20} weight="fill" className="shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-sm">Negocio bloqueado</p>
            <p>
              {statement.billingStatus?.blockMessage ||
                statement.billingStatus?.blockReason ||
                'Este negocio se encuentra bloqueado por cuota o mantenimiento vencido. Registrá el pago para desbloquearlo.'}
            </p>
          </div>
        </div>
      )}

      {/* Resumen financiero */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          title="Total acordado"
          value={
            isMembership
              ? formatCurrency(statement.totalPaid, statement.currency)
              : formatCurrency(statement.totalPrice || 0, statement.currency)
          }
          subtitle={saleModalityDisplay}
        />
        <StatCard
          title="Pagado"
          value={
            <span className={statement.totalPaid > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-nx-ink'}>
              {formatCurrency(statement.totalPaid, statement.currency)}
            </span>
          }
          subtitle={statement.balance <= 0 && !isMembership ? 'Acuerdo liquidado' : undefined}
        />
        <StatCard
          title="Saldo pendiente"
          value={
            <span className={statement.balance > 0 ? 'text-nx-ink font-bold' : 'text-emerald-700 dark:text-emerald-400'}>
              {formatCurrency(statement.balance, statement.currency)}
            </span>
          }
          subtitle={
            pendingInstallments.length > 0
              ? `Próxima cuota: ${formatDateShort(pendingInstallments[0].dueDate)}`
              : statement.balance <= 0
              ? 'Sin saldo pendiente'
              : undefined
          }
        />
      </div>

      {/* Detalles del contrato */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-nx-surface-2/60 border border-nx-border text-xs">
        <div>
          <dt className="text-nx-ink-2 font-medium">Forma de venta</dt>
          <dd className="font-bold text-nx-ink mt-0.5">{saleModalityDisplay}</dd>
        </div>
        <div>
          <dt className="text-nx-ink-2 font-medium">Modalidad de pago</dt>
          <dd className="font-bold text-nx-ink mt-0.5">
            {isCredit
              ? `Crédito: prima ${formatCurrency(statement.downPayment, statement.currency)} y ${installments.length} cuotas`
              : isMembership
              ? 'Mensual'
              : 'Contado'}
          </dd>
        </div>
        <div>
          <dt className="text-nx-ink-2 font-medium">Fecha de registro</dt>
          <dd className="font-bold text-nx-ink mt-0.5">{statement.saleDate || '—'}</dd>
        </div>
        <div>
          <dt className="text-nx-ink-2 font-medium flex items-center gap-1">
            <Wrench size={13} />
            <span>Mantenimiento</span>
          </dt>
          <dd className={`font-bold mt-0.5 ${m.status === 'EN_COBRO' ? 'text-amber-800 dark:text-amber-200' : 'text-nx-ink'}`}>
            {maintenanceText}
          </dd>
        </div>
      </dl>

      {/* Plan de cuotas (si es venta a crédito) */}
      {isCredit && installments.length > 0 && (
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
              Plan de cuotas ({installments.length})
            </h4>
            <span className="text-xs text-nx-ink-2">
              {pendingInstallments.length === 0
                ? 'Todas las cuotas pagadas'
                : `${pendingInstallments.length} cuota(s) pendiente(s)`}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-nx-border">
            <table className="w-full text-xs text-left min-w-[540px]">
              <thead className="bg-nx-surface-2/80 text-nx-ink-2 border-b border-nx-border">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Cuota</th>
                  <th className="py-2.5 px-3 font-semibold">Vencimiento</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Monto</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Abonado</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Pendiente</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Estado</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border bg-nx-surface">
                {installments.map((inst) => {
                  const b = INSTALLMENT_BADGE[inst.status] || { label: inst.status, variant: 'neutral' };
                  const isPaid = inst.status === 'PAGADA';
                  return (
                    <tr key={inst.id} className={inst.status === 'VENCIDA' ? 'bg-rose-50/40 dark:bg-rose-950/40' : ''}>
                      <td className="py-2.5 px-3 font-bold text-nx-ink">Cuota #{inst.installmentNumber}</td>
                      <td className={`py-2.5 px-3 ${inst.status === 'VENCIDA' ? 'text-rose-700 dark:text-rose-400 font-bold' : 'text-nx-ink-2'}`}>
                        {formatDateShort(inst.dueDate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-nx-ink">
                        {formatCurrency(inst.amount, statement.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                        {formatCurrency(inst.paidAmount, statement.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-nx-ink">
                        {formatCurrency(inst.pendingAmount, statement.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge variant={b.variant}>{b.label}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {!isPaid && (
                          <button
                            type="button"
                            onClick={() =>
                              setPaymentModalState({
                                open: true,
                                initialKind: 'CUOTA',
                                initialInstallmentId: inst.id,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 cursor-pointer"
                          >
                            <span>Pagar</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Equipos entregados */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
              Equipo entregado ({equipment.length})
            </h4>
          </div>
          {statement.agreementId && (
            <button
              type="button"
              onClick={() => setEquipmentModal({ open: true, item: null })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 cursor-pointer"
            >
              <Plus size={13} weight="bold" />
              <span>Agregar pieza</span>
            </button>
          )}
        </div>

        {equipment.length === 0 ? (
          <div className="p-4 rounded-xl border border-nx-border bg-nx-surface-2/50 text-center text-xs text-nx-ink-2">
            No hay equipos entregados registrados para este negocio.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-nx-border">
            <table className="w-full text-xs text-left min-w-[560px]">
              <thead className="bg-nx-surface-2/80 text-nx-ink-2 border-b border-nx-border">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Pieza</th>
                  <th className="py-2.5 px-3 font-semibold">Marca / Modelo</th>
                  <th className="py-2.5 px-3 font-semibold">Número de serie</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Estado</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border bg-nx-surface">
                {equipment.map((eq) => {
                  const isEditingSerial = editingSerialId === eq.id;
                  const typeLabel = EQUIPMENT_TYPE_LABELS[eq.equipmentType] || eq.equipmentType;
                  return (
                    <tr key={eq.id} className="hover:bg-nx-surface-2/40 transition-colors">
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-nx-ink block">{eq.description || typeLabel}</span>
                      </td>
                      <td className="py-2.5 px-3 text-nx-ink-2">
                        {eq.brand} {eq.model ? `· ${eq.model}` : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {isEditingSerial ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={serialInput}
                              onChange={(e) => setSerialInput(e.target.value)}
                              placeholder="N.º de serie"
                              className="h-7 px-2 border border-purple-300 dark:border-purple-800/60 rounded text-xs bg-nx-surface text-nx-ink w-36 font-mono"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveSerial(eq)}
                              disabled={saveEquipmentMutation.isPending}
                              className="p-1 rounded bg-purple-700 text-white hover:bg-purple-800 cursor-pointer"
                              title="Guardar serie"
                            >
                              <Check size={12} weight="bold" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSerialId(null)}
                              className="p-1 rounded text-nx-ink-3 hover:text-nx-ink cursor-pointer"
                              title="Cancelar"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 group">
                            <span className={eq.serialNumber ? 'text-nx-ink font-semibold' : 'text-nx-ink-3 italic'}>
                              {eq.serialNumber || 'Sin serie registrada'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStartEditSerial(eq)}
                              className="opacity-0 group-hover:opacity-100 text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 p-0.5 cursor-pointer transition-opacity"
                              title="Editar número de serie"
                            >
                              <PencilSimple size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                            eq.status === 'ENTREGADO'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60'
                              : eq.status === 'RETIRADO'
                              ? 'bg-nx-surface-2 text-nx-ink-2 border border-nx-border-strong'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              eq.status === 'ENTREGADO'
                                ? 'bg-emerald-500'
                                : eq.status === 'RETIRADO'
                                ? 'bg-nx-ink-3'
                                : 'bg-amber-500'
                            }`}
                          />
                          {EQUIPMENT_STATUS_LABELS[eq.status] || eq.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setEquipmentModal({ open: true, item: eq })}
                          className="p-1 text-nx-ink-3 hover:text-nx-ink rounded cursor-pointer"
                          title="Editar detalles del equipo"
                        >
                          <PencilSimple size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Historial de pagos */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-nx-ink uppercase tracking-wider">
            Historial de pagos ({payments.length})
          </h4>
        </div>

        {payments.length === 0 ? (
          <div className="p-4 rounded-xl border border-nx-border bg-nx-surface-2/50 text-center text-xs text-nx-ink-2">
            No hay pagos registrados para este negocio.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-nx-border">
            <table className="w-full text-xs text-left min-w-[540px]">
              <thead className="bg-nx-surface-2/80 text-nx-ink-2 border-b border-nx-border">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Fecha</th>
                  <th className="py-2.5 px-3 font-semibold">Concepto</th>
                  <th className="py-2.5 px-3 font-semibold">Método</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Monto</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Comprobante</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nx-border bg-nx-surface">
                {payments.map((p) => {
                  const voided = !!p.voidedAt;
                  const kindLabel =
                    PAYMENT_KIND_LABELS[p.kind as keyof typeof PAYMENT_KIND_LABELS] ||
                    (p.kind === 'MANTENIMIENTO'
                      ? 'Mantenimiento'
                      : p.kind === 'MEMBRESIA'
                      ? 'Membresía mensual'
                      : p.kind);

                  return (
                    <tr key={p.id} className={voided ? 'bg-nx-surface-2/60 opacity-60' : 'hover:bg-nx-surface-2/40 transition-colors'}>
                      <td className="py-2.5 px-3 font-medium text-nx-ink-2 whitespace-nowrap">
                        {p.paidAt ? formatDateShort(p.paidAt) : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`font-semibold text-nx-ink block ${voided ? 'line-through' : ''}`}>
                          {kindLabel}
                        </span>
                        {p.notes && <span className="text-xs text-nx-ink-2 block truncate max-w-xs">{p.notes}</span>}
                      </td>
                      <td className="py-2.5 px-3 text-nx-ink-2">
                        {METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                        {p.referenceNumber && <span className="text-xs text-nx-ink-3 block font-mono">Ref: {p.referenceNumber}</span>}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink whitespace-nowrap">
                        <span className={voided ? 'line-through text-nx-ink-3' : 'text-emerald-700 dark:text-emerald-400'}>
                          {formatCurrency(p.amount, p.currency)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {p.paymentProofUrl ? (
                          <a
                            href={p.paymentProofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200"
                          >
                            <Paperclip size={13} />
                            <span>Ver</span>
                          </a>
                        ) : (
                          <span className="text-nx-ink-3 text-xs">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {voided ? (
                          <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold">Anulado</span>
                        ) : p.source === 'COMMERCIAL' ? (
                          <button
                            type="button"
                            onClick={() => setVoidTarget(p)}
                            className="text-xs text-nx-ink-3 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                          >
                            Anular
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Acuerdo comercial */}
      {agreementOpen && (
        <CommercialAgreementModal
          isOpen={agreementOpen}
          onClose={() => setAgreementOpen(false)}
          businessId={businessId}
          businessName={businessName}
          existing={null}
        />
      )}

      {/* Modal: Registrar pago */}
      {paymentModalState.open && (
        <CommercialPaymentModal
          isOpen={paymentModalState.open}
          onClose={() => setPaymentModalState({ open: false })}
          businessId={businessId}
          businessName={businessName}
          data={statement}
          initialKind={paymentModalState.initialKind}
          initialInstallmentId={paymentModalState.initialInstallmentId}
        />
      )}

      {/* Modal: Equipo */}
      {equipmentModal.open && (
        <CommercialEquipmentModal
          isOpen={equipmentModal.open}
          onClose={() => setEquipmentModal({ open: false, item: null })}
          businessId={businessId}
          agreementId={statement.agreementId || ''}
          equipment={equipmentModal.item}
        />
      )}

      {/* Modal: Anular pago */}
      {voidTarget && (
        <VoidCommercialPaymentModal
          isOpen={!!voidTarget}
          onClose={() => setVoidTarget(null)}
          businessId={businessId}
          payment={voidTarget}
        />
      )}
    </div>
  );
};
