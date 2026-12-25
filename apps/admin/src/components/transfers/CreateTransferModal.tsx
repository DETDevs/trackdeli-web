import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  ArrowsLeftRight,
  MagnifyingGlass,
  Plus,
  Trash,
  WarningCircle,
  CheckCircle,
  CircleNotch,
  Package,
  Storefront,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  getPosTransferDestinations,
  getPosProducts,
  getPosPresentations,
  createPosTransfer,
  type CreateTransferDto,
  type TransferDestination,
  type PosProductItem,
  type PosProductPresentation,
  type StockTransfer,
  type MissingDestinationProduct,
} from 'api-client';
import { formatQuantity } from '../../utils/formatters';
import { extractApiErrorMessage, generateIdempotencyKey } from '../../utils/productCost';
import { BarcodeScanButton } from '../common/BarcodeScanButton';
import {
  barcodesMatchEquivalent,
  lookupProductByBarcodeViaApi,
} from '../../utils/barcodeMatching';

interface CreateTransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (transfer: StockTransfer) => void;
}

interface TransferDraftLine {
  product: PosProductItem;
  qtyInput: string;
  presentationId: string;
  presentations: PosProductPresentation[];
  loadingPresentations: boolean;
}

function getIneligibleReason(p: PosProductItem): string | null {
  if (p.tracksBatches || p.hasBatches) {
    return 'No se puede trasladar en esta versión';
  }
  if (p.isRecipe) {
    return 'No se puede trasladar en esta versión';
  }
  if (p.isService || p.type === 'SERVICE' || p.trackStock === false) {
    return 'No controla inventario';
  }
  if (p.isVariantParent) {
    return 'Seleccioná una variante específica';
  }
  return null;
}

export const CreateTransferModal: React.FC<CreateTransferModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const [destinations, setDestinations] = useState<TransferDestination[]>([]);
  const [products, setProducts] = useState<PosProductItem[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [toBusinessId, setToBusinessId] = useState('');
  const [notes, setNotes] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [lines, setLines] = useState<TransferDraftLine[]>([]);

  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isConcurrentNotice, setIsConcurrentNotice] = useState(false);
  const [canRetrySameKey, setCanRetrySameKey] = useState(false);
  const [missingProducts, setMissingProducts] = useState<MissingDestinationProduct[]>([]);

  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');
  const idempotencySignatureRef = useRef<string>('');

  useEffect(() => {
    if (!isOpen) {
      idempotencyKeyRef.current = '';
      idempotencySignatureRef.current = '';
      isSubmittingRef.current = false;
      return;
    }
    let active = true;
    idempotencyKeyRef.current = '';
    idempotencySignatureRef.current = '';
    isSubmittingRef.current = false;
    setIsLoadingData(true);
    setLoadError(null);
    setSubmitError(null);
    setIsConcurrentNotice(false);
    setCanRetrySameKey(false);
    setMissingProducts([]);
    setStep('form');
    setNotes('');
    setSearchQuery('');
    setLines([]);
    setToBusinessId('');

    Promise.all([
      getPosTransferDestinations(),
      getPosProducts({ isActive: true }),
    ])
      .then(([destRes, prodsRes]) => {
        if (!active) return;
        const destList = Array.isArray(destRes?.data) ? destRes.data : [];
        setDestinations(destList);
        if (destList.length === 1) {
          setToBusinessId(destList[0].id);
        }
        setProducts(Array.isArray(prodsRes) ? prodsRes : []);
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(
          extractApiErrorMessage(err, 'No se pudieron cargar las sucursales ni los productos.'),
        );
      })
      .finally(() => {
        if (active) setIsLoadingData(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen]);

  const addedProductIds = useMemo(
    () => new Set(lines.map((l) => l.product.id)),
    [lines],
  );

  const filteredProducts = useMemo(() => {
    const rawQ = searchQuery.trim();
    const q = rawQ.toLowerCase();
    const list = q
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            String(p.sku || '').toLowerCase().includes(q) ||
            String(p.barcode || '').toLowerCase().includes(q) ||
            barcodesMatchEquivalent(p.barcode, rawQ),
        )
      : products;
    return list.slice(0, 25);
  }, [products, searchQuery]);

  const selectedDestination = useMemo(
    () => destinations.find((d) => d.id === toBusinessId) || null,
    [destinations, toBusinessId],
  );

  if (!isOpen) return null;

  const handleAddProduct = (p: PosProductItem) => {
    if (getIneligibleReason(p) || addedProductIds.has(p.id)) return;
    setSubmitError(null);
    setMissingProducts([]);

    setLines((prev) => [
      ...prev,
      {
        product: p,
        qtyInput: '1',
        presentationId: '',
        presentations: Array.isArray(p.presentations)
          ? p.presentations.filter((pr) => pr.isActive !== false)
          : [],
        loadingPresentations: !Array.isArray(p.presentations),
      },
    ]);

    if (!Array.isArray(p.presentations)) {
      getPosPresentations(p.id)
        .then((presList) => {
          const activePres = Array.isArray(presList)
            ? presList.filter((pr) => pr.isActive !== false)
            : [];
          setLines((prev) =>
            prev.map((l) =>
              l.product.id === p.id
                ? { ...l, presentations: activePres, loadingPresentations: false }
                : l,
            ),
          );
        })
        .catch(() => {
          setLines((prev) =>
            prev.map((l) =>
              l.product.id === p.id ? { ...l, loadingPresentations: false } : l,
            ),
          );
        });
    }
  };

  const handleRemoveLine = (productId: string) => {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
    setSubmitError(null);
    setMissingProducts([]);
  };

  const handleLineQtyChange = (productId: string, qtyInput: string) => {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, qtyInput } : l)),
    );
    setSubmitError(null);
  };

  const handleLinePresentationChange = (productId: string, presentationId: string) => {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, presentationId } : l)),
    );
    setSubmitError(null);
  };

  const validateBeforeConfirm = (): boolean => {
    setSubmitError(null);
    setMissingProducts([]);
    if (!toBusinessId) {
      setSubmitError('Seleccioná la sucursal destino.');
      return false;
    }
    if (lines.length === 0) {
      setSubmitError('Agregá al menos un producto para trasladar.');
      return false;
    }
    for (const l of lines) {
      const qty = Number((l.qtyInput || '').replace(',', '.'));
      if (!Number.isFinite(qty) || qty <= 0) {
        setSubmitError(`Indicá una cantidad mayor a 0 para "${l.product.name}".`);
        return false;
      }
    }
    return true;
  };

  const handleProceedConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateBeforeConfirm()) return;
    setSubmitError(null);
    setIsConcurrentNotice(false);
    setCanRetrySameKey(false);
    setStep('confirm');
  };

  const handleConfirmSend = async () => {
    if (isSubmittingRef.current) return;
    if (!validateBeforeConfirm()) {
      setStep('form');
      return;
    }

    const payload: CreateTransferDto = {
      toBusinessId,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items: lines.map((l) => ({
        productId: l.product.id,
        qty: Number((l.qtyInput || '').replace(',', '.')),
        ...(l.presentationId ? { presentationId: l.presentationId } : {}),
      })),
    };
    const signature = JSON.stringify(payload);

    // 413e: Reutilizar la misma clave si el contenido no cambió; generar una nueva si cambió
    if (!idempotencyKeyRef.current || idempotencySignatureRef.current !== signature) {
      idempotencyKeyRef.current = generateIdempotencyKey('trf');
      idempotencySignatureRef.current = signature;
    }
    const keyToSend = idempotencyKeyRef.current;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setIsConcurrentNotice(false);
    setCanRetrySameKey(false);
    setMissingProducts([]);
    try {
      const created = await createPosTransfer(payload, undefined, {
        'Idempotency-Key': keyToSend,
      });
      // Traslado creado: limpiar clave para que el próximo traslado use una nueva
      idempotencyKeyRef.current = '';
      idempotencySignatureRef.current = '';
      toast.success(`Traslado ${created.transferNumber} enviado`);
      onCreated(created);
    } catch (err: any) {
      const status = err?.response?.status;
      const data = err?.response?.data;
      const code = data?.code || data?.message?.code;
      const isNetworkOrTimeout = !err?.response || err?.code === 'ECONNABORTED';

      if (status === 409 && code === 'CONCURRENT_REQUEST_IN_PROGRESS') {
        setIsConcurrentNotice(true);
        setCanRetrySameKey(true);
        setSubmitError(
          'Este traslado ya se está procesando. Esperá un momento y volvé a intentar.',
        );
      } else if (isNetworkOrTimeout) {
        setIsConcurrentNotice(false);
        setCanRetrySameKey(true);
        setSubmitError(
          'No recibimos respuesta del servidor. Podés volver a intentar sin duplicar el traslado.',
        );
      } else if (
        code === 'DESTINATION_PRODUCTS_MISSING' &&
        Array.isArray(data?.missingProducts)
      ) {
        setMissingProducts(data.missingProducts);
        setSubmitError(
          data.message ||
            'Hay productos que no existen en la sucursal destino. Crealos allá o activá el catálogo compartido.',
        );
        setStep('form');
      } else {
        setSubmitError(
          extractApiErrorMessage(err, 'No se pudo enviar el traslado.'),
        );
        setStep('form');
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-nx-surface rounded-2xl shadow-2xl border border-nx-border-strong overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-nx-border flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-800/60 flex items-center justify-center text-purple-700 dark:text-purple-300 shrink-0">
              <ArrowsLeftRight size={19} weight="bold" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-nx-ink truncate">
                {step === 'confirm' ? 'Confirmar envío de traslado' : 'Nuevo traslado'}
              </h2>
              <p className="text-xs text-nx-ink-2">
                {step === 'confirm'
                  ? 'Revisá el resumen antes de descontar stock de esta sucursal.'
                  : 'Enviá mercancía hacia otra sucursal activa de tu grupo.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={18} weight="bold" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {isLoadingData ? (
            <div className="py-12 text-center text-nx-ink-2 flex items-center justify-center gap-2">
              <CircleNotch size={18} className="animate-spin text-purple-600 dark:text-purple-300" />
              <span>Cargando sucursales y productos...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200 flex items-start gap-2">
              <WarningCircle size={18} className="shrink-0 mt-0.5 text-red-600 dark:text-red-300" />
              <span>{loadError}</span>
            </div>
          ) : destinations.length === 0 ? (
            <div className="p-6 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-200 text-center space-y-1.5">
              <Storefront size={28} className="mx-auto text-amber-600 dark:text-amber-300" />
              <p className="font-bold text-sm">No hay sucursales destino disponibles</p>
              <p className="text-xs text-amber-900 dark:text-amber-200">
                Tu grupo necesita al menos otra sucursal activa para enviar traslados.
              </p>
            </div>
          ) : step === 'form' ? (
            <form id="create-transfer-form" onSubmit={handleProceedConfirm} className="space-y-4">
              {submitError && (
                <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200 space-y-2">
                  <div className="flex items-start gap-2">
                    <WarningCircle size={18} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                    <span className="font-semibold">{submitError}</span>
                  </div>
                  {missingProducts.length > 0 && (
                    <div className="pl-6 space-y-1.5">
                      <p className="text-xs text-red-800 dark:text-red-200">
                        Estos productos no existen en la sucursal destino. Crealos allá o activá el catálogo compartido:
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-red-950 dark:text-red-200 font-medium">
                        {missingProducts.map((mp) => (
                          <li key={mp.productId}>
                            <span>{mp.name}</span>
                            {(mp.barcode || mp.sku) && (
                              <span className="text-red-700 dark:text-red-300 font-mono ml-1.5">
                                ({[mp.barcode && `Cód: ${mp.barcode}`, mp.sku && `SKU: ${mp.sku}`]
                                  .filter(Boolean)
                                  .join(' · ')})
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Sucursal destino */}
              <div>
                <label className="block text-xs font-semibold text-nx-ink mb-1">
                  Sucursal destino <span className="text-red-600 dark:text-red-300">*</span>
                </label>
                <select
                  value={toBusinessId}
                  onChange={(e) => {
                    setToBusinessId(e.target.value);
                    setSubmitError(null);
                    setMissingProducts([]);
                  }}
                  required
                  className="w-full h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                >
                  <option value="">Seleccioná la sucursal destino...</option>
                  {destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.posAddress ? ` — ${d.posAddress}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Buscador de productos */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-nx-ink">
                  Agregar productos de esta sucursal
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <MagnifyingGlass
                      size={16}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar producto por nombre, SKU o código de barras..."
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-xs text-nx-ink focus:outline-none focus:bg-nx-surface focus:border-purple-600"
                    />
                  </div>
                  <BarcodeScanButton
                    compact
                    title="Escanear producto para traslado"
                    label="Escanear"
                    testId="create-transfer-scan-btn"
                    onDetected={async (code) => {
                      const localHit = products.find(
                        (p) =>
                          barcodesMatchEquivalent(p.barcode, code) ||
                          (Array.isArray(p.presentations) &&
                            p.presentations.some((pr) => barcodesMatchEquivalent(pr.barcode, code))),
                      );
                      if (localHit) {
                        const reason = getIneligibleReason(localHit);
                        if (reason) {
                          setSearchQuery(localHit.barcode || code);
                          toast.error(`${localHit.name}: ${reason}`);
                        } else if (addedProductIds.has(localHit.id)) {
                          toast.success(`${localHit.name} ya está en el traslado.`);
                        } else {
                          handleAddProduct(localHit);
                          toast.success(`Agregado: ${localHit.name}`);
                        }
                        return;
                      }
                      const apiHit = await lookupProductByBarcodeViaApi(code);
                      if (apiHit.status === 'found') {
                        const reason = getIneligibleReason(apiHit.product);
                        if (reason) {
                          setSearchQuery(apiHit.product.barcode || code);
                          toast.error(`${apiHit.product.name}: ${reason}`);
                        } else {
                          handleAddProduct(apiHit.product);
                          toast.success(`Agregado: ${apiHit.product.name}`);
                        }
                      } else if (apiHit.status === 'error') {
                        setSearchQuery(code);
                        toast.error('No se pudo comprobar');
                      } else {
                        setSearchQuery(code);
                        toast.error('No encontramos ningún producto con ese código.');
                      }
                    }}
                  />
                </div>

                <div className="max-h-52 overflow-y-auto rounded-xl border border-nx-border-strong divide-y divide-nx-border bg-nx-surface">
                  {filteredProducts.length === 0 ? (
                    <div className="p-4 text-center text-nx-ink-2">
                      No se encontraron productos con esa búsqueda.
                    </div>
                  ) : (
                    filteredProducts.map((p) => {
                      const ineligibleReason = getIneligibleReason(p);
                      const isAdded = addedProductIds.has(p.id);
                      const isDisabled = Boolean(ineligibleReason) || isAdded;
                      return (
                        <div
                          key={p.id}
                          className={`px-3 py-2.5 flex items-center justify-between gap-2.5 ${
                            isDisabled ? 'bg-nx-surface-2/80 text-nx-ink-3' : 'hover:bg-purple-50/40 dark:hover:bg-purple-950/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`font-semibold truncate ${
                                  isDisabled ? 'text-nx-ink-2' : 'text-nx-ink'
                                }`}
                              >
                                {p.name}
                              </span>
                              {(p.tracksBatches || p.hasBatches) && (
                                <span className="px-1.5 py-0.5 rounded bg-nx-border-strong text-nx-ink-2 text-xs font-medium">
                                  Lotes
                                </span>
                              )}
                              {p.isRecipe && (
                                <span className="px-1.5 py-0.5 rounded bg-nx-border-strong text-nx-ink-2 text-xs font-medium">
                                  Receta
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-nx-ink-2 flex items-center gap-2 flex-wrap mt-0.5">
                              <span>
                                Stock: {formatQuantity(Number(p.stock ?? 0), p.unit)}
                              </span>
                              {p.sku && <span className="font-mono">SKU: {p.sku}</span>}
                              {ineligibleReason && (
                                <span className="text-amber-800 dark:text-amber-200 font-medium">
                                  · {ineligibleReason}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleAddProduct(p)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 shrink-0 ${
                              isAdded
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 cursor-default'
                                : isDisabled
                                  ? 'bg-nx-surface-2 text-nx-ink-3 border border-nx-border-strong cursor-not-allowed'
                                  : 'bg-purple-600 hover:bg-purple-700 text-white cursor-pointer'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <CheckCircle size={14} weight="bold" />
                                <span>Agregado</span>
                              </>
                            ) : (
                              <>
                                <Plus size={14} weight="bold" />
                                <span>Agregar</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Líneas seleccionadas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-nx-ink">
                    Productos a enviar ({lines.length})
                  </span>
                </div>

                {lines.length === 0 ? (
                  <div className="p-5 rounded-xl border border-dashed border-nx-border-strong bg-nx-surface-2/50 text-center text-nx-ink-2 space-y-1">
                    <Package size={24} className="mx-auto text-nx-ink-3" />
                    <p>Todavía no agregaste productos al traslado.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {lines.map((line) => (
                      <div
                        key={line.product.id}
                        className="p-3 rounded-xl border border-nx-border-strong bg-nx-surface-2/50 flex flex-col sm:flex-row sm:items-center gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-nx-ink truncate">
                            {line.product.name}
                          </p>
                          <p className="text-xs text-nx-ink-2">
                            Existencia actual:{' '}
                            <strong className="text-nx-ink">
                              {formatQuantity(Number(line.product.stock ?? 0), line.product.unit)}
                            </strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                          {line.presentations.length > 0 && (
                            <select
                              value={line.presentationId}
                              onChange={(e) =>
                                handleLinePresentationChange(line.product.id, e.target.value)
                              }
                              aria-label={`Presentación para ${line.product.name}`}
                              className="h-10 px-2.5 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600"
                            >
                              <option value="">Unidad base ({line.product.unit})</option>
                              {line.presentations.map((pr) => (
                                <option key={pr.id} value={pr.id}>
                                  {pr.name} (×{pr.factor})
                                </option>
                              ))}
                            </select>
                          )}

                          <div className="w-28">
                            <input
                              type="number"
                              min="0.001"
                              step="any"
                              required
                              value={line.qtyInput}
                              onChange={(e) =>
                                handleLineQtyChange(line.product.id, e.target.value)
                              }
                              aria-label={`Cantidad para ${line.product.name}`}
                              className="w-full h-10 px-3 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono text-nx-ink focus:outline-none focus:border-purple-600"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveLine(line.product.id)}
                            aria-label={`Quitar ${line.product.name}`}
                            className="w-10 h-10 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Trash size={15} weight="bold" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Notas */}
              <div>
                <label className="block text-xs font-semibold text-nx-ink mb-1">
                  Notas <span className="font-normal text-nx-ink-2">(opcional)</span>
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Reposición semanal de vitrina o pedido urgente..."
                  className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs text-nx-ink focus:outline-none focus:border-purple-600 resize-none"
                />
              </div>
            </form>
          ) : (
            /* Paso 2: Confirmación con resumen */
            <div className="space-y-4">
              {submitError && (
                <div
                  role="alert"
                  data-testid="transfer-confirm-alert"
                  className={`p-3.5 rounded-xl border flex items-start gap-2.5 ${
                    isConcurrentNotice
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-950 dark:text-amber-200'
                      : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200'
                  }`}
                >
                  <WarningCircle
                    size={18}
                    weight="fill"
                    className={`shrink-0 mt-0.5 ${
                      isConcurrentNotice
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-red-600 dark:text-red-300'
                    }`}
                  />
                  <span className="font-semibold">{submitError}</span>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 flex items-start gap-2.5 text-amber-950 dark:text-amber-200">
                <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Se va a descontar de esta sucursal al enviar</p>
                  <p className="text-xs text-amber-900 dark:text-amber-200 mt-0.5">
                    El inventario quedará en tránsito hasta que{' '}
                    <strong>{selectedDestination?.name}</strong> confirme la recepción.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-nx-surface-2 border border-nx-border-strong space-y-1">
                <p className="text-nx-ink-2">Sucursal destino</p>
                <p className="text-sm font-bold text-nx-ink">
                  {selectedDestination?.name}
                </p>
                {notes.trim() && (
                  <p className="text-xs text-nx-ink-2 pt-1">
                    <strong>Notas:</strong> {notes.trim()}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-nx-border-strong overflow-hidden">
                <table className="w-full text-left text-xs text-nx-ink-2">
                  <thead className="bg-nx-surface-2 border-b border-nx-border-strong font-semibold text-nx-ink-2">
                    <tr>
                      <th className="py-2.5 px-3">Producto</th>
                      <th className="py-2.5 px-3">Presentación</th>
                      <th className="py-2.5 px-3 text-right">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nx-border">
                    {lines.map((line) => {
                      const pres = line.presentations.find(
                        (pr) => pr.id === line.presentationId,
                      );
                      return (
                        <tr key={line.product.id}>
                          <td className="py-2.5 px-3 font-semibold text-nx-ink">
                            {line.product.name}
                          </td>
                          <td className="py-2.5 px-3 text-nx-ink-2">
                            {pres ? `${pres.name} (×${pres.factor})` : `Unidad base (${line.product.unit})`}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink">
                            {line.qtyInput}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex items-center justify-end gap-2 shrink-0">
          {step === 'confirm' ? (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setSubmitError(null);
                  setIsConcurrentNotice(false);
                  setCanRetrySameKey(false);
                  setStep('form');
                }}
                className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Volver a editar
              </button>
              <button
                type="button"
                data-testid="transfer-confirm-send-btn"
                disabled={isSubmitting}
                onClick={handleConfirmSend}
                className="min-h-[40px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <CircleNotch size={14} className="animate-spin" />}
                <span>
                  {isSubmitting
                    ? 'Enviando...'
                    : canRetrySameKey
                      ? 'Reintentar envío'
                      : 'Confirmar envío'}
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              {destinations.length > 0 && (
                <button
                  type="submit"
                  form="create-transfer-form"
                  disabled={isLoadingData || lines.length === 0 || !toBusinessId}
                  className="min-h-[40px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Revisar y enviar
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
