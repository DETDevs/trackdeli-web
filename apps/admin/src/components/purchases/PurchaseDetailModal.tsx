import React from 'react';
import {
  X,
  Truck,
  XCircle,
  Trash,
  CreditCard,
  PencilSimple,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import {
  type PosPurchase,
  type PosPurchaseRevisionsResponse,
  getPosPurchaseById,
  getPosPurchaseRevisions,
} from 'api-client';
import { formatCurrency, formatQuantity } from '../../utils/formatters';
import { formatManaguaDate, formatManaguaDateTime } from '../../utils/dateManagua';
import { extractApiErrorMessage } from '../../utils/productCost';
import {
  computeBaseUnitCost,
  computeBaseUnitsTotal,
  pluralizeUnitLabel,
  resolveBaseUnitLabel,
  roundFactor,
} from '../../utils/packagingLevels';
import {
  hasPurchaseFinancialBreakdown,
  normalizeTaxRateDecimal,
  round2,
} from '../../utils/purchaseFinancials';

export interface PurchaseDetailModalProps {
  isOpen: boolean;
  purchaseId: string | null;
  initialPurchase?: PosPurchase | null;
  currency?: string;
  canCorrect?: boolean;
  zIndexClass?: string;
  onClose: () => void;
  onRequestVoid?: (purchase: PosPurchase) => void;
  onRequestCorrect?: (purchase: PosPurchase) => void;
}

const formatDateOnly = (val?: string | null): string => {
  if (!val) return '—';
  const s = String(val).trim();
  return formatManaguaDate(/^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s);
};

const PAYABLE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendiente',
  PARTIALLY_PAID: 'Abono parcial',
  PAID: 'Pagada',
  CANCELLED: 'Cancelada',
};

export const PurchaseDetailModal: React.FC<PurchaseDetailModalProps> = ({
  isOpen,
  purchaseId,
  initialPurchase = null,
  currency = 'NIO',
  canCorrect = false,
  zIndexClass = 'z-50',
  onClose,
  onRequestVoid,
  onRequestCorrect,
}) => {
  const {
    data: fetchedPurchase,
    isLoading,
    error,
  } = useQuery<PosPurchase>({
    queryKey: ['pos', 'purchases', 'detail', purchaseId],
    queryFn: () => getPosPurchaseById(purchaseId!),
    enabled: isOpen && Boolean(purchaseId),
    staleTime: 10000,
  });

  const purchase =
    fetchedPurchase ||
    (initialPurchase && (initialPurchase.purchaseDate || initialPurchase.items)
      ? initialPurchase
      : null);
  const hasCorrections = Boolean(
    (purchase?.revision ?? 0) > 0 || purchase?.correctedAt,
  );

  const { data: revisionsData, isLoading: isLoadingRevisions } =
    useQuery<PosPurchaseRevisionsResponse>({
      queryKey: ['pos', 'purchases', 'revisions', purchaseId, purchase?.revision ?? 0],
      queryFn: () => getPosPurchaseRevisions(purchaseId!),
      enabled: isOpen && Boolean(purchaseId) && hasCorrections,
      staleTime: 10000,
    });

  if (!isOpen || !purchaseId) return null;

  const isVoided = purchase?.status === 'VOIDED';
  const items = purchase?.items || [];
  const hasBatches = items.some(
    (it) => Boolean(it.lotNumber || it.batchNumber || it.expiryDate),
  );
  const payable = purchase?.payableAccount || null;
  const activePaymentsCount = payable
    ? (payable.payments || []).filter((p) => !p.isVoided).length
    : 0;
  const showFinancialBreakdown = hasPurchaseFinancialBreakdown(purchase);
  const finSubtotal =
    purchase?.subtotal != null
      ? Number(purchase.subtotal)
      : round2(items.reduce((acc, it) => acc + Number(it.subtotal || 0), 0));
  const finDiscountAmount = Number(purchase?.discountAmount ?? 0);
  const finDiscountPct =
    purchase?.discountPct != null ? Number(purchase.discountPct) : null;
  const finTaxAmount = Number(purchase?.taxAmount ?? 0);
  const finTaxRateDec = normalizeTaxRateDecimal(purchase?.taxRate);
  const finTaxRateLabel =
    finTaxRateDec != null ? `${round2(finTaxRateDec * 100)} %` : null;
  const finInventoryCost = round2(
    items.reduce((acc, it) => acc + Number(it.subtotal || 0), 0),
  );
  const finCostModeLabel =
    purchase?.costIncludesTax === true
      ? 'con IVA'
      : purchase?.costIncludesTax === false
        ? 'sin IVA'
        : null;

  return (
    <div className={`fixed inset-0 ${zIndexClass} bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200`}>
      <div className="bg-nx-surface rounded-t-3xl sm:rounded-2xl border border-nx-border-strong shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-nx-border flex items-center justify-between gap-2 bg-nx-surface shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isVoided ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300' : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <Truck size={22} weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-nx-ink truncate">
                  {purchase?.invoiceNumber
                    ? `Factura ${purchase.invoiceNumber}`
                    : `Compra #${purchaseId.slice(0, 8)}`}
                </h3>
                {purchase && (
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      isVoided
                        ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                    }`}
                  >
                    {isVoided ? 'Anulada' : 'Recibida'}
                  </span>
                )}
                {hasCorrections && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/60">
                    Corregida
                  </span>
                )}
              </div>
              <p className="text-xs text-nx-ink-2 truncate mt-0.5">
                {purchase?.supplier?.name || 'Sin proveedor asignado'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="w-11 h-11 rounded-xl hover:bg-nx-surface-2 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink transition-colors shrink-0 cursor-pointer"
          >
            <X size={20} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4 text-xs text-nx-ink-2">
          {error && !purchase && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-200">
              {extractApiErrorMessage(error, 'No se pudo cargar el detalle de la compra.')}
            </div>
          )}

          {isLoading && !purchase ? (
            <div className="py-12 text-center text-xs text-nx-ink-2">
              Cargando detalle de la compra...
            </div>
          ) : purchase ? (
            <>
              {/* Alerta de anulación */}
              {isVoided && (
                <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl space-y-1 text-red-900 dark:text-red-200 text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <XCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0" />
                    <span>Esta compra fue anulada</span>
                  </div>
                  {purchase.voidReason && (
                    <p className="text-red-800 dark:text-red-200 break-words">
                      <strong>Motivo:</strong> {purchase.voidReason}
                    </p>
                  )}
                  <p className="text-red-700 dark:text-red-300">
                    Anulada por: <strong>{purchase.voidedBy?.name || 'Usuario'}</strong>
                    {purchase.voidedAt ? ` el ${formatManaguaDateTime(purchase.voidedAt)}` : ''}
                  </p>
                </div>
              )}

              {/* Cabecera */}
              <div className="p-4 bg-nx-surface-2 rounded-2xl border border-nx-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="min-w-0">
                  <span className="text-nx-ink-2 block">Proveedor</span>
                  <strong className="text-nx-ink break-words block mt-0.5">
                    {purchase.supplier?.name || 'Sin proveedor'}
                  </strong>
                  {purchase.supplier?.taxId && (
                    <span className="text-nx-ink-2 font-mono block mt-0.5 break-all">
                      RUC: {purchase.supplier.taxId}
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  <span className="text-nx-ink-2 block">N.º de factura</span>
                  <strong className="font-mono text-nx-ink break-all block mt-0.5">
                    {purchase.invoiceNumber || 'Sin número'}
                  </strong>
                </div>

                <div className="min-w-0">
                  <span className="text-nx-ink-2 block">Fecha de compra</span>
                  <strong className="text-nx-ink block mt-0.5">
                    {formatDateOnly(purchase.purchaseDate)}
                  </strong>
                </div>

                <div className="min-w-0">
                  <span className="text-nx-ink-2 block">Registrada por</span>
                  <strong className="text-nx-ink break-words block mt-0.5">
                    {purchase.createdBy?.name || 'Usuario'}
                  </strong>
                </div>
              </div>

              {/* Cuenta por pagar asociada */}
              {payable && (
                <div className="p-3.5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CreditCard size={18} weight="duotone" className="text-purple-700 dark:text-purple-300 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-bold text-purple-950 dark:text-purple-200">
                        Compra a crédito —{' '}
                        {PAYABLE_STATUS_LABELS[payable.status] || payable.status}
                      </p>
                      <p className="text-purple-800 dark:text-purple-200">
                        Vence el {formatDateOnly(payable.dueDate)} ·{' '}
                        {activePaymentsCount}{' '}
                        {activePaymentsCount === 1 ? 'abono activo' : 'abonos activos'}
                      </p>
                    </div>
                  </div>
                  <div className="sm:text-right font-mono shrink-0">
                    <span className="text-purple-800 dark:text-purple-200 block">
                      Original: {formatCurrency(Number(payable.originalAmount), currency)}
                    </span>
                    <span className="font-bold text-purple-950 dark:text-purple-200 block">
                      Saldo: {formatCurrency(Number(payable.balance), currency)}
                    </span>
                  </div>
                </div>
              )}

              {/* Ítems: móvil en tarjetas / escritorio en tabla */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-nx-ink">
                    Productos ingresados ({items.length})
                  </span>
                  <span className="font-bold font-mono text-sm text-nx-ink sm:hidden">
                    {showFinancialBreakdown ? 'Total a pagar' : 'Total'}:{' '}
                    {formatCurrency(Number(purchase.total), currency)}
                  </span>
                </div>

                {/* Vista móvil */}
                <div className="sm:hidden space-y-2.5">
                  {items.map((it) => {
                    const lot = it.lotNumber || it.batchNumber;
                    const factor = roundFactor(Number(it.conversionFactor || 1));
                    const hasPackaging = factor > 1;
                    const baseLabel = resolveBaseUnitLabel(it.product);
                    const baseQty =
                      it.baseQty != null && Number(it.baseQty) > 0
                        ? Number(it.baseQty)
                        : computeBaseUnitsTotal(Number(it.quantity), factor);
                    const pkgRaw = (it.presentationName || 'caja').trim();
                    const pkgSingular = pkgRaw.toLowerCase();
                    const pkgPlural = pluralizeUnitLabel(pkgRaw, Number(it.quantity)).toLowerCase();
                    const baseSingular = baseLabel.toLowerCase();
                    const basePlural = pluralizeUnitLabel(baseLabel, baseQty).toLowerCase();
                    const baseCost = computeBaseUnitCost(Number(it.unitCost), factor);
                    const hasLineDisc =
                      (it.lineDiscountPct != null && Number(it.lineDiscountPct) > 0) ||
                      (it.lineDiscountAmount != null && Number(it.lineDiscountAmount) > 0);
                    return (
                      <div
                        key={it.id}
                        className="p-3 rounded-xl border border-nx-border-strong bg-nx-surface space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-xs text-nx-ink break-words">
                              {it.product?.name || `Producto (${it.productId.slice(0, 8)})`}
                            </p>
                            {(it.product?.barcode || it.product?.sku) && (
                              <p className="text-xs font-mono text-nx-ink-2 break-all">
                                {it.product?.barcode || it.product?.sku}
                              </p>
                            )}
                          </div>
                          <span className="font-bold font-mono text-xs text-nx-ink shrink-0">
                            {formatCurrency(Number(it.subtotal), currency)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-nx-ink-2">
                          {hasPackaging ? (
                            <div className="space-y-0.5">
                              <div>
                                <span className="font-medium text-nx-ink">
                                  {it.quantity} {pkgPlural}
                                </span>{' '}
                                <span className="text-nx-ink-2">
                                  ({baseQty} {basePlural})
                                </span>
                              </div>
                              <div className="font-mono text-nx-ink-2">
                                {formatCurrency(Number(it.unitCost), currency)}/{pkgSingular} ·{' '}
                                {formatCurrency(baseCost, currency)}/{baseSingular}
                              </div>
                            </div>
                          ) : (
                            <span>
                              {formatQuantity(it.quantity, it.product?.unit || 'UND')} ×{' '}
                              {formatCurrency(Number(it.unitCost), currency)}
                            </span>
                          )}
                          {hasLineDisc && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/60 font-mono text-xs">
                              {it.grossUnitCost != null
                                ? `Lista ${formatCurrency(Number(it.grossUnitCost), currency)} · `
                                : ''}
                              {it.lineDiscountPct != null && Number(it.lineDiscountPct) > 0
                                ? `−${round2(Number(it.lineDiscountPct))} %`
                                : `−${formatCurrency(Number(it.lineDiscountAmount || 0), currency)}`}
                            </span>
                          )}
                          {it.taxExempt && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-nx-surface-2 text-nx-ink-2 border border-nx-border text-xs">
                              Exento
                            </span>
                          )}
                          {lot && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60 font-mono font-semibold text-xs">
                              Lote: {lot}
                            </span>
                          )}
                          {it.expiryDate && (
                            <span className="text-nx-ink-2">
                              Vence: {formatDateOnly(it.expiryDate)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {showFinancialBreakdown && (
                    <div
                      data-testid="purchase-detail-financial-breakdown-mobile"
                      className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="text-nx-ink-2 font-sans">Subtotal</span>
                        <span className="text-nx-ink">{formatCurrency(finSubtotal, currency)}</span>
                      </div>
                      {finDiscountAmount > 0 && (
                        <div className="flex items-center justify-between font-mono text-emerald-800 dark:text-emerald-300">
                          <span className="font-sans">
                            Descuento{finDiscountPct != null ? ` (${round2(finDiscountPct)} %)` : ''}
                          </span>
                          <span>−{formatCurrency(finDiscountAmount, currency)}</span>
                        </div>
                      )}
                      {finTaxAmount > 0 && (
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-nx-ink-2 font-sans">
                            IVA{finTaxRateLabel ? ` (${finTaxRateLabel})` : ''}
                          </span>
                          <span className="text-nx-ink">{formatCurrency(finTaxAmount, currency)}</span>
                        </div>
                      )}
                      <div className="pt-1.5 border-t border-nx-border flex items-center justify-between font-mono">
                        <span className="font-bold text-nx-ink font-sans">Total a pagar</span>
                        <span className="font-bold text-sm text-nx-ink">
                          {formatCurrency(Number(purchase.total), currency)}
                        </span>
                      </div>
                      <div className="pt-1 flex items-center justify-between font-mono text-nx-ink-2">
                        <span className="font-sans">
                          Costo que entra al inventario{finCostModeLabel ? ` (${finCostModeLabel})` : ''}
                        </span>
                        <span>{formatCurrency(finInventoryCost, currency)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Vista escritorio */}
                <div className="hidden sm:block border border-nx-border-strong rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs text-nx-ink-2">
                    <thead className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3.5">Producto</th>
                        {hasBatches && <th className="py-2.5 px-3">Lote</th>}
                        {hasBatches && <th className="py-2.5 px-3">Vence</th>}
                        <th className="py-2.5 px-3 text-right">Cantidad</th>
                        <th className="py-2.5 px-3 text-right">Costo unit.</th>
                        <th className="py-2.5 px-3.5 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border bg-nx-surface">
                      {items.map((it) => {
                        const lot = it.lotNumber || it.batchNumber;
                        const factor = roundFactor(Number(it.conversionFactor || 1));
                        const hasPackaging = factor > 1;
                        const baseLabel = resolveBaseUnitLabel(it.product);
                        const baseQty =
                          it.baseQty != null && Number(it.baseQty) > 0
                            ? Number(it.baseQty)
                            : computeBaseUnitsTotal(Number(it.quantity), factor);
                        const pkgRaw = (it.presentationName || 'caja').trim();
                        const pkgSingular = pkgRaw.toLowerCase();
                        const pkgPlural = pluralizeUnitLabel(pkgRaw, Number(it.quantity)).toLowerCase();
                        const baseSingular = baseLabel.toLowerCase();
                        const basePlural = pluralizeUnitLabel(baseLabel, baseQty).toLowerCase();
                        const baseCost = computeBaseUnitCost(Number(it.unitCost), factor);
                        return (
                          <tr key={it.id} className="hover:bg-nx-surface-2/70">
                            <td className="py-2.5 px-3.5">
                              <div className="font-semibold text-nx-ink">
                                {it.product?.name || `Producto (${it.productId.slice(0, 8)})`}
                              </div>
                              {(it.product?.barcode || it.product?.sku) && (
                                <div className="text-xs font-mono text-nx-ink-2">
                                  {it.product?.barcode || it.product?.sku}
                                </div>
                              )}
                            </td>
                            {hasBatches && (
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {lot ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded font-mono text-xs font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-800/60">
                                    {lot}
                                  </span>
                                ) : (
                                  <span className="text-nx-ink-3">—</span>
                                )}
                              </td>
                            )}
                            {hasBatches && (
                              <td className="py-2.5 px-3 whitespace-nowrap font-mono text-nx-ink-2">
                                {it.expiryDate ? formatDateOnly(it.expiryDate) : '—'}
                              </td>
                            )}
                            <td className="py-2.5 px-3 text-right font-mono font-medium whitespace-nowrap">
                              {hasPackaging ? (
                                <div>
                                  <div className="text-nx-ink">
                                    {it.quantity} {pkgPlural}
                                  </div>
                                  <div className="text-xs text-nx-ink-2 font-normal">
                                    ({baseQty} {basePlural})
                                  </div>
                                </div>
                              ) : (
                                formatQuantity(it.quantity, it.product?.unit || 'UND')
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                              {hasPackaging ? (
                                <div>
                                  <div className="text-nx-ink">
                                    {formatCurrency(Number(it.unitCost), currency)}/{pkgSingular}
                                  </div>
                                  <div className="text-xs text-nx-ink-2">
                                    {formatCurrency(baseCost, currency)}/{baseSingular}
                                  </div>
                                </div>
                              ) : (
                                formatCurrency(Number(it.unitCost), currency)
                              )}
                              {((it.lineDiscountPct != null && Number(it.lineDiscountPct) > 0) ||
                                (it.lineDiscountAmount != null &&
                                  Number(it.lineDiscountAmount) > 0)) && (
                                <div className="text-xs text-emerald-700 dark:text-emerald-300 font-normal">
                                  {it.grossUnitCost != null
                                    ? `${formatCurrency(Number(it.grossUnitCost), currency)} `
                                    : ''}
                                  {it.lineDiscountPct != null && Number(it.lineDiscountPct) > 0
                                    ? `(−${round2(Number(it.lineDiscountPct))} %)`
                                    : `(−${formatCurrency(Number(it.lineDiscountAmount || 0), currency)})`}
                                </div>
                              )}
                              {it.taxExempt && (
                                <div className="text-xs text-nx-ink-3 font-sans">Exento</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono font-semibold text-nx-ink whitespace-nowrap">
                              {formatCurrency(Number(it.subtotal), currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot
                      data-testid="purchase-detail-financial-footer"
                      className="bg-nx-surface-2 border-t border-nx-border-strong"
                    >
                      {showFinancialBreakdown ? (
                        <>
                          <tr>
                            <td
                              colSpan={hasBatches ? 5 : 3}
                              className="pt-2.5 pb-1 px-3.5 text-right text-nx-ink-2"
                            >
                              Subtotal
                            </td>
                            <td className="pt-2.5 pb-1 px-3.5 text-right font-mono text-nx-ink whitespace-nowrap">
                              {formatCurrency(finSubtotal, currency)}
                            </td>
                          </tr>
                          {finDiscountAmount > 0 && (
                            <tr>
                              <td
                                colSpan={hasBatches ? 5 : 3}
                                className="py-1 px-3.5 text-right text-emerald-800 dark:text-emerald-300"
                              >
                                Descuento
                                {finDiscountPct != null ? ` (${round2(finDiscountPct)} %)` : ''}
                              </td>
                              <td className="py-1 px-3.5 text-right font-mono text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                                −{formatCurrency(finDiscountAmount, currency)}
                              </td>
                            </tr>
                          )}
                          {finTaxAmount > 0 && (
                            <tr>
                              <td
                                colSpan={hasBatches ? 5 : 3}
                                className="py-1 px-3.5 text-right text-nx-ink-2"
                              >
                                IVA{finTaxRateLabel ? ` (${finTaxRateLabel})` : ''}
                              </td>
                              <td className="py-1 px-3.5 text-right font-mono text-nx-ink whitespace-nowrap">
                                {formatCurrency(finTaxAmount, currency)}
                              </td>
                            </tr>
                          )}
                          <tr className="border-t border-nx-border">
                            <td
                              colSpan={hasBatches ? 5 : 3}
                              className="pt-2 pb-1 px-3.5 text-right font-bold text-nx-ink"
                            >
                              Total a pagar
                            </td>
                            <td className="pt-2 pb-1 px-3.5 text-right font-bold font-mono text-nx-ink text-sm whitespace-nowrap">
                              {formatCurrency(Number(purchase.total), currency)}
                            </td>
                          </tr>
                          <tr>
                            <td
                              colSpan={hasBatches ? 5 : 3}
                              className="pt-0.5 pb-2.5 px-3.5 text-right text-nx-ink-2"
                            >
                              Costo que entra al inventario
                              {finCostModeLabel ? ` (${finCostModeLabel})` : ''}
                            </td>
                            <td className="pt-0.5 pb-2.5 px-3.5 text-right font-mono text-nx-ink-2 whitespace-nowrap">
                              {formatCurrency(finInventoryCost, currency)}
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr>
                          <td
                            colSpan={hasBatches ? 5 : 3}
                            className="py-3 px-3.5 text-right font-bold text-nx-ink"
                          >
                            Total de la compra
                          </td>
                          <td className="py-3 px-3.5 text-right font-bold font-mono text-nx-ink text-sm whitespace-nowrap">
                            {formatCurrency(Number(purchase.total), currency)}
                          </td>
                        </tr>
                      )}
                    </tfoot>
                  </table>
                </div>
              </div>

              {purchase.notes && (
                <div className="p-3.5 bg-nx-surface-2 rounded-xl border border-nx-border-strong text-xs">
                  <span className="font-bold text-nx-ink block mb-0.5">Observaciones</span>
                  <p className="text-nx-ink-2 break-words">{purchase.notes}</p>
                </div>
              )}

              {/* Historial de correcciones (381c) */}
              {hasCorrections && (
                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-nx-ink uppercase tracking-wider">
                      <ClockCounterClockwise
                        size={16}
                        weight="bold"
                        className="text-amber-700 dark:text-amber-300"
                      />
                      <span>Historial de correcciones</span>
                    </div>
                    {purchase.revision ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60">
                        Rev. {purchase.revision}
                      </span>
                    ) : null}
                  </div>

                  {isLoadingRevisions ? (
                    <p className="text-xs text-nx-ink-2">Cargando historial...</p>
                  ) : revisionsData && revisionsData.revisions.length > 0 ? (
                    <div className="space-y-2.5">
                      {revisionsData.revisions.map((rev) => {
                        const cs = rev.changesSummary || {};
                        const headerEntries = Array.isArray(cs.headerChanges)
                          ? cs.headerChanges
                          : cs.headerChanges && typeof cs.headerChanges === 'object'
                            ? Object.entries(cs.headerChanges).map(([k, v]) => ({
                                field: k,
                                before: (v as any)?.before,
                                after: (v as any)?.after,
                              }))
                            : [];
                        const addedItems = Array.isArray(cs.addedItems) ? cs.addedItems : [];
                        const removedItems = Array.isArray(cs.removedItems) ? cs.removedItems : [];
                        const modifiedItems = Array.isArray(cs.modifiedItems)
                          ? cs.modifiedItems
                          : [];

                        return (
                          <div
                            key={rev.revisionNumber}
                            className="p-3 rounded-xl bg-nx-surface border border-nx-border space-y-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-bold text-nx-ink">
                                Corrección #{rev.revisionNumber}
                                {rev.correctedByName ? ` · ${rev.correctedByName}` : ''}
                              </span>
                              <span className="text-nx-ink-3 font-mono">
                                {formatManaguaDateTime(rev.createdAt)}
                              </span>
                            </div>

                            <p className="text-nx-ink">
                              <span className="text-nx-ink-2 font-semibold">Motivo: </span>
                              {rev.reason}
                            </p>

                            {typeof cs.totalBefore === 'number' &&
                              typeof cs.totalAfter === 'number' &&
                              cs.totalBefore !== cs.totalAfter && (
                                <p className="font-mono text-nx-ink-2">
                                  Total: {formatCurrency(cs.totalBefore, currency)} →{' '}
                                  <strong className="text-nx-ink">
                                    {formatCurrency(cs.totalAfter, currency)}
                                  </strong>
                                </p>
                              )}

                            {headerEntries.length > 0 && (
                              <div className="text-nx-ink-2 space-y-0.5">
                                {headerEntries.map((h: any, idx: number) => {
                                  const fieldKey = String(h.field || '');
                                  const FIELD_LABELS: Record<string, string> = {
                                    invoiceNumber: 'N.º de factura',
                                    supplierId: 'Proveedor',
                                    supplier: 'Proveedor',
                                    purchaseDate: 'Fecha de compra',
                                    notes: 'Observaciones',
                                    dueDate: 'Fecha de vencimiento',
                                  };
                                  const label = h.label || FIELD_LABELS[fieldKey] || fieldKey;
                                  const fmtVal = (v: unknown) => {
                                    if (v == null || v === '') return '—';
                                    const s = String(v);
                                    if (
                                      (fieldKey === 'purchaseDate' || fieldKey === 'dueDate') &&
                                      /^\d{4}-\d{2}-\d{2}/.test(s)
                                    ) {
                                      return formatDateOnly(s);
                                    }
                                    return s;
                                  };
                                  return (
                                    <div key={idx}>
                                      • {label}: {fmtVal(h.before)} →{' '}
                                      <strong className="text-nx-ink">
                                        {fmtVal(h.after)}
                                      </strong>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {modifiedItems.length > 0 && (
                              <div className="text-nx-ink-2 space-y-0.5">
                                {modifiedItems.map((m, idx) => (
                                  <div key={idx}>
                                    • Modificado: <strong className="text-nx-ink">{m.productName}</strong>{' '}
                                    ({m.before?.quantity ?? '—'} ×{' '}
                                    {m.before?.unitCost != null
                                      ? formatCurrency(Number(m.before.unitCost), currency)
                                      : '—'}{' '}
                                    → {m.after?.quantity ?? '—'} ×{' '}
                                    {m.after?.unitCost != null
                                      ? formatCurrency(Number(m.after.unitCost), currency)
                                      : '—'}
                                    )
                                  </div>
                                ))}
                              </div>
                            )}

                            {addedItems.length > 0 && (
                              <div className="text-emerald-800 dark:text-emerald-300 space-y-0.5">
                                {addedItems.map((a: any, idx: number) => (
                                  <div key={idx}>
                                    + Agregado: <strong>{a.productName || a.name || 'Producto'}</strong>{' '}
                                    ({a.quantity} ×{' '}
                                    {formatCurrency(Number(a.unitCost ?? 0), currency)})
                                  </div>
                                ))}
                              </div>
                            )}

                            {removedItems.length > 0 && (
                              <div className="text-red-700 dark:text-red-300 space-y-0.5">
                                {removedItems.map((r: any, idx: number) => (
                                  <div key={idx}>
                                    − Quitado: <strong>{r.productName || r.name || 'Producto'}</strong>{' '}
                                    ({r.quantity})
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : purchase.lastCorrectionReason ? (
                    <div className="p-3 rounded-xl bg-nx-surface border border-nx-border text-xs space-y-1">
                      <p className="text-nx-ink">
                        <span className="text-nx-ink-2 font-semibold">Último motivo: </span>
                        {purchase.lastCorrectionReason}
                      </p>
                      {purchase.correctedByName && (
                        <p className="text-nx-ink-3">
                          Por {purchase.correctedByName}
                          {purchase.correctedAt
                            ? ` · ${formatManaguaDateTime(purchase.correctedAt)}`
                            : ''}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-nx-surface-2 border-t border-nx-border flex flex-col-reverse sm:flex-row items-center justify-between gap-2 shrink-0">
          <div className="w-full sm:w-auto flex flex-col sm:flex-row items-center gap-2">
            {purchase && !isVoided && canCorrect && onRequestCorrect && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestCorrect(purchase);
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <PencilSimple size={15} weight="bold" />
                <span>Corregir compra</span>
              </button>
            )}
            {purchase && !isVoided && onRequestVoid && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequestVoid(purchase);
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash size={15} weight="bold" />
                <span>Anular esta compra</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-xs font-semibold transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
