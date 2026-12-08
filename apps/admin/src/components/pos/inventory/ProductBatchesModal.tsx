import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Package,
  PencilSimple,
  ArrowsClockwise,
  WarningCircle,
  Clock,
  Info,
  Trash,
} from '@phosphor-icons/react';
import {
  getPosProductBatches,
  type PosBatchStockBalance,
  type PosProductItem,
  type PosProductBatchItem,
} from 'api-client';
import { formatCurrency, formatQuantity } from '../../../utils/formatters';
import { getBatchStatusMeta } from '../../../utils/batchStatus';
import {
  formatCalendarDate,
  isBatchExpiredDate,
  round2,
  round3,
} from '../../../utils/batchExpiry';
import { extractApiErrorMessage } from '../../../utils/productCost';
import { EditBatchModal, type BatchToEdit } from './EditBatchModal';
import { RegularizeBatchesModal } from './RegularizeBatchesModal';
import { useAuthStore } from '../../../store/auth.store';

interface ProductBatchesModalProps {
  isOpen: boolean;
  product: PosProductItem | null;
  currency?: string;
  canManageCatalog: boolean;
  onClose: () => void;
  onBatchesUpdated: () => void;
  onWriteOffBatch?: (product: PosProductItem, batch: PosProductBatchItem) => void;
}

export const ProductBatchesModal: React.FC<ProductBatchesModalProps> = ({
  isOpen,
  product,
  currency = 'NIO',
  canManageCatalog,
  onClose,
  onBatchesUpdated,
  onWriteOffBatch,
}) => {
  const user = useAuthStore((s) => s.user);
  const roleUpper = String(user?.role || '').toUpperCase();
  const canRegularize =
    roleUpper === 'SUPERADMIN' ||
    roleUpper === 'ENCARGADO' ||
    Boolean(user?.isOrgOwner);

  const [batches, setBatches] = useState<PosProductBatchItem[]>([]);
  const [stockBalance, setStockBalance] = useState<PosBatchStockBalance | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [batchToEdit, setBatchToEdit] = useState<BatchToEdit | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isRegularizeOpen, setIsRegularizeOpen] = useState(false);

  const loadBatches = useCallback(async () => {
    if (!product?.id) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await getPosProductBatches(product.id);
      setBatches(Array.isArray(res?.batches) ? res.batches : []);
      setStockBalance(res?.stockBalance ?? null);
    } catch (err: any) {
      setErrorMsg(extractApiErrorMessage(err, 'No se pudieron cargar los lotes del producto.'));
      setBatches([]);
      setStockBalance(null);
    } finally {
      setIsLoading(false);
    }
  }, [product?.id]);

  useEffect(() => {
    if (isOpen && product?.id) {
      loadBatches();
    } else {
      setBatches([]);
      setStockBalance(null);
      setErrorMsg(null);
    }
  }, [isOpen, product?.id, loadBatches]);

  if (!isOpen || !product) return null;

  const unit = (product.unit || 'UND').toUpperCase();
  const batchesWithoutDateCount = batches.filter(
    (b) => !(b.expiryDateYmd || b.expiryDate) && b.quantity > 0,
  ).length;
  const activeBatches = batches.filter((b) => b.quantity > 0);
  const emptyBatches = batches.filter((b) => b.quantity <= 0);
  const orderedBatches = [...activeBatches, ...emptyBatches];

  const batchSummary = activeBatches.reduce(
    (acc, b) => {
      const qty = round3(Number(b.quantity ?? 0));
      const unitCost = round2(Number(b.cost ?? product.cost ?? 0));
      const inv = round2(qty * unitCost);
      const isExp =
        b.status === 'VENCIDO' || isBatchExpiredDate(b.expiryDateYmd ?? b.expiryDate);
      if (isExp) {
        acc.expiredUnits = round3(acc.expiredUnits + qty);
        acc.expiredInvestment = round2(acc.expiredInvestment + inv);
      } else {
        acc.sellableUnits = round3(acc.sellableUnits + qty);
        acc.sellableInvestment = round2(acc.sellableInvestment + inv);
      }
      return acc;
    },
    { sellableUnits: 0, sellableInvestment: 0, expiredUnits: 0, expiredInvestment: 0 },
  );

  const handleOpenEdit = (b: PosProductBatchItem) => {
    setBatchToEdit({
      id: b.id,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      expiryDateYmd: b.expiryDateYmd,
      quantity: b.quantity,
      productName: product.name,
      unit,
    });
    setIsEditOpen(true);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-in fade-in duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-batches-title"
      >
        <div className="bg-nx-surface w-full sm:max-w-3xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-nx-border overflow-hidden flex flex-col max-h-[92dvh]">
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-nx-border flex items-center justify-between bg-nx-surface-2/70 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <Package size={20} weight="duotone" />
              </div>
              <div className="min-w-0">
                <h2 id="product-batches-title" className="text-sm sm:text-base font-bold text-nx-ink truncate">
                  Lotes y vencimientos
                </h2>
                <p className="text-xs text-nx-ink-2 truncate">
                  {product.name} · Existencia total:{' '}
                  <span className="font-semibold text-nx-ink">
                    {formatQuantity(product.stock ?? 0, unit)}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={loadBatches}
                disabled={isLoading}
                className="w-11 h-11 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl transition-colors"
                title="Recargar lotes"
                aria-label="Recargar lotes"
              >
                <ArrowsClockwise size={18} className={isLoading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-11 h-11 flex items-center justify-center text-nx-ink-2 hover:text-nx-ink hover:bg-nx-surface-2 rounded-xl transition-colors"
                aria-label="Cerrar lotes"
              >
                <X size={20} weight="bold" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {errorMsg && (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl flex items-start justify-between gap-2 text-xs text-red-800 dark:text-red-200">
                <div className="flex items-start gap-2">
                  <WarningCircle size={18} className="shrink-0 text-red-600 dark:text-red-300 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={loadBatches}
                  className="font-semibold underline shrink-0"
                >
                  Reintentar
                </button>
              </div>
            )}

            {stockBalance && stockBalance.difference !== 0 && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
                <div className="flex items-start gap-2.5 min-w-0">
                  <WarningCircle size={18} weight="fill" className="shrink-0 text-amber-600 dark:text-amber-300 mt-0.5" />
                  <p className="font-semibold">
                    El stock del producto ({stockBalance.productStock}) no coincide con sus lotes ({stockBalance.batchesSum}). Diferencia: {stockBalance.difference}.
                  </p>
                </div>
                {canRegularize && (
                  <button
                    type="button"
                    onClick={() => setIsRegularizeOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Regularizar lotes
                  </button>
                )}
              </div>
            )}

            {batchesWithoutDateCount > 0 && canManageCatalog && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <Clock size={18} className="shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {batchesWithoutDateCount === 1
                      ? 'Hay 1 lote sin fecha de vencimiento'
                      : `Hay ${batchesWithoutDateCount} lotes sin fecha de vencimiento`}
                  </p>
                  <p className="text-amber-800 dark:text-amber-200 mt-0.5">
                    Completá la fecha en cada lote para recibir alertas y priorizar la rotación FEFO al vender.
                  </p>
                </div>
              </div>
            )}

            {canManageCatalog && (
              <div className="p-3 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 rounded-xl flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200">
                <Info size={16} className="shrink-0 text-blue-700 dark:text-blue-300 mt-0.5" />
                <span>
                  Desde acá podés editar código o vencimiento de cada lote y dar de baja lotes vencidos. Para ingresar un lote nuevo por compra, andá a{' '}
                  <Link
                    to="/pos/purchases"
                    onClick={onClose}
                    className="font-semibold underline hover:text-blue-950"
                  >
                    Compras
                  </Link>{' '}
                  o registrá una entrada por Ajuste de existencia.
                </span>
              </div>
            )}

            {canManageCatalog && activeBatches.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-emerald-900 dark:text-emerald-200 block">
                      Inversión en lotes vigentes
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-300">
                      {formatQuantity(batchSummary.sellableUnits, unit)} vendibles
                    </span>
                  </div>
                  <span className="font-mono font-bold text-sm text-emerald-900 dark:text-emerald-200 whitespace-nowrap">
                    {formatCurrency(batchSummary.sellableInvestment, currency)}
                  </span>
                </div>

                <div
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 ${
                    batchSummary.expiredUnits > 0
                      ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-800/60'
                      : 'bg-nx-surface-2 border-nx-border-strong'
                  }`}
                >
                  <div>
                    <span
                      className={`font-semibold block ${
                        batchSummary.expiredUnits > 0 ? 'text-red-900 dark:text-red-200' : 'text-nx-ink-2'
                      }`}
                    >
                      Pérdida en lotes vencidos en stock
                    </span>
                    <span
                      className={
                        batchSummary.expiredUnits > 0 ? 'text-red-700 dark:text-red-300' : 'text-nx-ink-2'
                      }
                    >
                      {formatQuantity(batchSummary.expiredUnits, unit)} sin vender
                    </span>
                  </div>
                  <span
                    className={`font-mono font-bold text-sm whitespace-nowrap ${
                      batchSummary.expiredUnits > 0 ? 'text-red-700 dark:text-red-300' : 'text-nx-ink-2'
                    }`}
                  >
                    {formatCurrency(batchSummary.expiredInvestment, currency)}
                  </span>
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-7 h-7 border-3 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-nx-ink-2">Cargando lotes...</p>
              </div>
            ) : orderedBatches.length === 0 ? (
              <div className="py-10 text-center space-y-2 border border-dashed border-nx-border-strong rounded-xl">
                <Package size={32} className="text-nx-ink-3 mx-auto" />
                <p className="text-sm font-semibold text-nx-ink">Sin lotes registrados</p>
                <p className="text-xs text-nx-ink-2 max-w-sm mx-auto">
                  Los lotes se generan al crear el producto con existencia inicial, al activar control de lotes con inventario existente o al ingresar mercadería.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Cards (< sm) */}
                <div className="sm:hidden space-y-2.5">
                  {orderedBatches.map((b) => {
                    const effectiveExpiry = b.expiryDateYmd ?? b.expiryDate;
                    const meta = getBatchStatusMeta(b.status, effectiveExpiry);
                    const isExpiredWithStock = b.status === 'VENCIDO' && b.quantity > 0;
                    return (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-xl border space-y-2.5 ${
                          b.quantity <= 0
                            ? 'bg-nx-surface-2/70 border-nx-border-strong opacity-75'
                            : 'bg-nx-surface border-nx-border-strong shadow-2xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-xs text-nx-ink bg-nx-surface-2 px-2 py-0.5 rounded">
                                {b.batchNumber}
                              </span>
                              {b.batchNumber === 'INICIAL' && (
                                <span className="text-xs font-semibold text-purple-800 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded border border-purple-200 dark:border-purple-800/60">
                                  Inicial
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-nx-ink-2 mt-1">
                              Vence:{' '}
                              <span className="font-medium text-nx-ink">
                                {effectiveExpiry ? formatCalendarDate(effectiveExpiry) : 'Sin fecha'}
                              </span>
                            </p>
                          </div>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${meta.badgeClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-2 border-t border-nx-border">
                          <div>
                            <span className="text-nx-ink-2">Existencia: </span>
                            <span className="font-bold text-nx-ink tabular-nums">
                              {formatQuantity(b.quantity, unit)}
                            </span>
                          </div>
                          {canManageCatalog && (
                            <span className="text-nx-ink-2 tabular-nums whitespace-nowrap">
                              Inversión: {formatCurrency(round2(Number(b.quantity || 0) * Number(b.cost ?? product.cost ?? 0)), currency)}
                            </span>
                          )}
                        </div>

                        {canManageCatalog && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(b)}
                              className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                                !effectiveExpiry
                                  ? 'bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 dark:hover:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800/60'
                                  : 'bg-nx-surface-2 hover:bg-nx-border text-nx-ink'
                              }`}
                            >
                              <PencilSimple size={15} weight="bold" />
                              <span>{!effectiveExpiry ? 'Completar fecha' : 'Editar'}</span>
                            </button>
                            {onWriteOffBatch && isExpiredWithStock && (
                              <button
                                type="button"
                                onClick={() => onWriteOffBatch(product, b)}
                                className="min-h-[44px] px-3 rounded-xl text-xs font-semibold bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800/60 inline-flex items-center justify-center gap-1.5"
                              >
                                <Trash size={15} weight="bold" />
                                <span>Dar de baja</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= sm) */}
                <div className="hidden sm:block bg-nx-surface rounded-xl border border-nx-border-strong overflow-x-auto">
                  <table className="w-full text-left text-xs text-nx-ink-2">
                    <thead className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                      <tr>
                        <th className="py-3 px-3.5">Lote</th>
                        <th className="py-3 px-3.5">Vencimiento</th>
                        <th className="py-3 px-3.5 text-center">Estado</th>
                        <th className="py-3 px-3.5 text-right">Existencia</th>
                        {canManageCatalog && <th className="py-3 px-3.5 text-right">Costo</th>}
                        {canManageCatalog && <th className="py-3 px-3.5 text-right">Inversión</th>}
                        {canManageCatalog && <th className="py-3 px-3.5 text-right">Acciones</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {orderedBatches.map((b) => {
                        const effectiveExpiry = b.expiryDateYmd ?? b.expiryDate;
                        const meta = getBatchStatusMeta(b.status, effectiveExpiry);
                        const isExpiredWithStock = b.status === 'VENCIDO' && b.quantity > 0;
                        return (
                          <tr
                            key={b.id}
                            className={`hover:bg-nx-surface-2/70 transition-colors ${
                              b.quantity <= 0 ? 'opacity-65' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3.5">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-nx-ink bg-nx-surface-2 px-2 py-0.5 rounded">
                                  {b.batchNumber}
                                </span>
                                {b.batchNumber === 'INICIAL' && (
                                  <span className="text-xs font-semibold text-purple-800 dark:text-purple-200 bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded border border-purple-200 dark:border-purple-800/60">
                                    Inicial
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3.5 whitespace-nowrap">
                              {effectiveExpiry ? (
                                <span className="tabular-nums text-nx-ink">
                                  {formatCalendarDate(effectiveExpiry)}
                                </span>
                              ) : (
                                <span className="text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/60">
                                  Sin fecha
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${meta.badgeClass}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                                {meta.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-semibold text-nx-ink tabular-nums whitespace-nowrap">
                              {formatQuantity(b.quantity, unit)}
                            </td>
                            {canManageCatalog && (
                              <td className="py-2.5 px-3.5 text-right text-nx-ink-2 tabular-nums whitespace-nowrap">
                                {b.cost != null ? formatCurrency(b.cost, currency) : '—'}
                              </td>
                            )}
                            {canManageCatalog && (
                              <td className="py-2.5 px-3.5 text-right font-semibold font-mono tabular-nums whitespace-nowrap text-nx-ink">
                                {formatCurrency(
                                  round2(Number(b.quantity || 0) * Number(b.cost ?? product.cost ?? 0)),
                                  currency,
                                )}
                              </td>
                            )}
                            {canManageCatalog && (
                              <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(b)}
                                    className={`min-h-[36px] px-2.5 rounded-lg font-semibold inline-flex items-center gap-1 transition-colors ${
                                      !effectiveExpiry
                                        ? 'bg-amber-100 dark:bg-amber-950/60 hover:bg-amber-200 dark:hover:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                                        : 'bg-nx-surface-2 hover:bg-nx-border text-nx-ink'
                                    }`}
                                    title={!effectiveExpiry ? 'Completar fecha de vencimiento' : 'Editar lote'}
                                  >
                                    <PencilSimple size={14} weight="bold" />
                                    <span>{!effectiveExpiry ? 'Completar' : 'Editar'}</span>
                                  </button>
                                  {onWriteOffBatch && isExpiredWithStock && (
                                    <button
                                      type="button"
                                      onClick={() => onWriteOffBatch(product, b)}
                                      className="min-h-[36px] px-2.5 rounded-lg font-semibold bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 border border-red-200 dark:border-red-800/60 inline-flex items-center gap-1 transition-colors"
                                      title="Dar de baja lote vencido"
                                    >
                                      <Trash size={14} weight="bold" />
                                      <span>Dar de baja</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3.5 border-t border-nx-border bg-nx-surface-2 flex justify-end shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 text-xs font-semibold text-nx-ink bg-nx-surface border border-nx-border-strong hover:bg-nx-surface-2 rounded-xl transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>

      <EditBatchModal
        isOpen={isEditOpen}
        batch={batchToEdit}
        onClose={() => {
          setIsEditOpen(false);
          setBatchToEdit(null);
        }}
        onSuccess={() => {
          loadBatches();
          onBatchesUpdated();
        }}
      />

      <RegularizeBatchesModal
        isOpen={isRegularizeOpen}
        productId={product.id}
        productName={product.name}
        unit={unit}
        onClose={() => setIsRegularizeOpen(false)}
        onSuccess={() => {
          loadBatches();
          onBatchesUpdated();
        }}
      />
    </>
  );
};

