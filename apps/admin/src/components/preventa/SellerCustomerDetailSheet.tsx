import React, { useEffect, useState } from 'react';
import {
  X,
  Phone,
  WhatsappLogo,
  NavigationArrow,
  ShoppingBag,
  Prohibit,
  PencilSimple,
  Crosshair,
  CircleNotch,
  WarningCircle,
  MapPin,
  Check,
  ClockCounterClockwise,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  createPreventaNoOrderVisit,
  updatePreventaCustomer,
  type MyRouteCustomer,
  type PreventaCustomer,
  type PreventaNoOrderReason,
  type PreventaOrder,
} from 'api-client';
import {
  NO_ORDER_REASON_OPTIONS,
  buildMapsHref,
  buildTelHref,
  buildWhatsAppHref,
  extractPreventaApiError,
  formatCordobas,
  formatNoOrderReason,
  formatVisitTime,
} from '../../utils/preventaFormatters';
import {
  generateClientRequestId,
  isNetworkLikeError,
  type QueuedNoOrderVisit,
  type QueuedPreorder,
} from '../../store/preventaOfflineQueue.store';
import type { PreventaOrderDraft } from '../../store/preventaOrderDraft.store';

export interface SellerCustomerViewModel {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  municipality: string | null;
  department: string | null;
  reference: string | null;
  latitude: number | null;
  longitude: number | null;
  isPendingReview: boolean;
  creditSummary: MyRouteCustomer['creditSummary'];
  status?: string;
  visit?: MyRouteCustomer['visit'];
}

export function fromPreventaCustomer(c: PreventaCustomer): SellerCustomerViewModel {
  return {
    id: c.id,
    name: c.name,
    contactName: c.contactName,
    phone: c.phone,
    whatsapp: c.whatsapp,
    address: c.address || c.lastAddressText,
    municipality: c.municipality,
    department: c.department,
    reference: c.reference || c.deliveryReference,
    latitude: c.latitude,
    longitude: c.longitude,
    isPendingReview: c.isPendingReview,
    creditSummary: c.creditSummary,
  };
}

interface SellerCustomerDetailSheetProps {
  customer: SellerCustomerViewModel | null;
  queuedVisit: QueuedNoOrderVisit | null;
  queuedOrder?: QueuedPreorder | null;
  todayOrder?: PreventaOrder | null;
  unfinishedDraft?: PreventaOrderDraft | null;
  visitDate: string;
  requireGpsOnVisit: boolean;
  onClose: () => void;
  onStartOrder: (customer: SellerCustomerViewModel) => void;
  onDiscardDraft?: (customerId: string) => void;
  onReviewQueuedOrder?: (queuedOrder: QueuedPreorder) => void;
  onVisitRecorded: () => void;
  onVisitQueuedOffline: (queued: QueuedNoOrderVisit) => void;
  onCustomerUpdated: (updated: SellerCustomerViewModel) => void;
}

function requestCurrentPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('GPS_UNAVAILABLE'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });
}

export const SellerCustomerDetailSheet: React.FC<SellerCustomerDetailSheetProps> = ({
  customer,
  queuedVisit,
  queuedOrder = null,
  todayOrder = null,
  unfinishedDraft = null,
  visitDate,
  requireGpsOnVisit,
  onClose,
  onStartOrder,
  onDiscardDraft,
  onReviewQueuedOrder,
  onVisitRecorded,
  onVisitQueuedOffline,
  onCustomerUpdated,
}) => {
  const [subView, setSubView] = useState<'detail' | 'no-order' | 'edit'>('detail');

  // Hoja "Visitado sin pedido"
  const [selectedReason, setSelectedReason] = useState<PreventaNoOrderReason>('CLOSED');
  const [noOrderNotes, setNoOrderNotes] = useState('');
  const [visitError, setVisitError] = useState<string | null>(null);
  const [isSavingVisit, setIsSavingVisit] = useState(false);

  // Hoja "Editar datos" (solo contacto, dirección, referencia y GPS)
  const [editContact, setEditContact] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editReference, setEditReference] = useState('');
  const [editLat, setEditLat] = useState<number | null>(null);
  const [editLng, setEditLng] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setSubView('detail');
    setSelectedReason('CLOSED');
    setNoOrderNotes('');
    setVisitError(null);
    setEditError(null);
    setEditContact(customer.contactName || '');
    setEditPhone(customer.phone || '');
    setEditWhatsapp(customer.whatsapp || '');
    setEditAddress(customer.address || '');
    setEditReference(customer.reference || '');
    setEditLat(customer.latitude ?? null);
    setEditLng(customer.longitude ?? null);
  }, [customer]);

  if (!customer) return null;

  const telHref = buildTelHref(customer.phone || customer.whatsapp);
  const whatsappHref = buildWhatsAppHref(customer.whatsapp, customer.phone);
  const mapsHref = buildMapsHref({
    latitude: customer.latitude,
    longitude: customer.longitude,
    address: customer.address,
    municipality: customer.municipality,
    department: customer.department,
  });

  const handleConfirmNoOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisitError(null);

    const cleanNotes = noOrderNotes.trim();
    if (selectedReason === 'OTHER' && !cleanNotes) {
      setVisitError('Escribí el motivo de la visita.');
      return;
    }

    setIsSavingVisit(true);
    let coords: { latitude: number | null; longitude: number | null } = {
      latitude: null,
      longitude: null,
    };

    if (requireGpsOnVisit) {
      try {
        coords = await requestCurrentPosition();
      } catch {
        setIsSavingVisit(false);
        setVisitError(
          'Para registrar la visita necesitamos tu ubicación. Activala en tu navegador.',
        );
        return;
      }
    }

    const clientRequestId = generateClientRequestId();
    const payload = {
      customerId: customer.id,
      noOrderReason: selectedReason,
      noOrderNotes: cleanNotes || null,
      latitude: coords.latitude,
      longitude: coords.longitude,
      visitDate,
      clientRequestId,
    };

    const queueFallback = () => {
      onVisitQueuedOffline({
        clientRequestId,
        customerId: customer.id,
        customerName: customer.name,
        visitDate,
        noOrderReason: selectedReason,
        noOrderNotes: cleanNotes || null,
        latitude: coords.latitude,
        longitude: coords.longitude,
        queuedAt: new Date().toISOString(),
      });
      toast('Sin señal. La visita quedó pendiente de enviar.');
      onClose();
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsSavingVisit(false);
      queueFallback();
      return;
    }

    try {
      await createPreventaNoOrderVisit(payload);
      toast.success('Visita registrada');
      onVisitRecorded();
      onClose();
    } catch (err: any) {
      if (isNetworkLikeError(err)) {
        queueFallback();
      } else {
        const msg = extractPreventaApiError(err, 'No se pudo registrar la visita.');
        setVisitError(msg);
      }
    } finally {
      setIsSavingVisit(false);
    }
  };

  const handleUseMyLocation = async () => {
    setEditError(null);
    setIsLocating(true);
    try {
      const pos = await requestCurrentPosition();
      setEditLat(pos.latitude);
      setEditLng(pos.longitude);
      toast.success('Ubicación capturada');
    } catch {
      setEditError(
        'No pudimos obtener tu ubicación. Verificá los permisos de GPS en tu navegador.',
      );
    } finally {
      setIsLocating(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setIsSavingEdit(true);
    try {
      const updated = await updatePreventaCustomer(customer.id, {
        contactName: editContact.trim() || null,
        phone: editPhone.trim() || null,
        whatsapp: editWhatsapp.trim() || null,
        address: editAddress.trim() || null,
        reference: editReference.trim() || null,
        latitude: editLat,
        longitude: editLng,
      });
      toast.success('Datos del cliente actualizados');
      onCustomerUpdated({
        ...customer,
        contactName: updated.contactName,
        phone: updated.phone,
        whatsapp: updated.whatsapp,
        address: updated.address,
        reference: updated.reference,
        latitude: updated.latitude,
        longitude: updated.longitude,
      });
      setSubView('detail');
    } catch (err: any) {
      setEditError(extractPreventaApiError(err, 'No se pudieron guardar los cambios.'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={customer.name}
    >
      <div className="bg-nx-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Barra superior de la hoja */}
        <div className="px-4 py-3.5 border-b border-nx-border flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-nx-ink truncate">
              {subView === 'no-order'
                ? 'Visitado sin pedido'
                : subView === 'edit'
                  ? 'Editar datos'
                  : customer.name}
            </h2>
            <p className="text-xs text-nx-ink-2 truncate mt-0.5">
              {subView === 'detail'
                ? customer.contactName || 'Ficha del cliente'
                : customer.name}
            </p>
          </div>
          <button
            type="button"
            onClick={subView === 'detail' ? onClose : () => setSubView('detail')}
            aria-label={subView === 'detail' ? 'Cerrar ficha' : 'Volver a la ficha'}
            className="min-h-[44px] min-w-[44px] -mr-2 -my-1.5 flex items-center justify-center rounded-xl text-nx-ink-2 hover:bg-nx-surface-2 cursor-pointer shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {subView === 'detail' && (
            <>
              {/* Borrador sin terminar para este cliente */}
              {unfinishedDraft && unfinishedDraft.items.length > 0 && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
                    <ClockCounterClockwise
                      size={16}
                      weight="bold"
                      className="text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                    />
                    <span className="font-semibold">
                      Tenés un pedido sin terminar para este cliente ({unfinishedDraft.items.length}{' '}
                      {unfinishedDraft.items.length === 1 ? 'producto' : 'productos'})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onStartOrder(customer)}
                      className="min-h-[44px] px-3 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                    >
                      Seguir
                    </button>
                    <button
                      type="button"
                      onClick={() => onDiscardDraft?.(customer.id)}
                      className="min-h-[44px] px-3 rounded-xl border border-amber-300 dark:border-amber-800/60 bg-nx-surface text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              )}

              {/* Estado de pedido o visita hoy si existe */}
              {queuedOrder ? (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                    queuedOrder.syncStatus === 'NEEDS_REVIEW'
                      ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <span>
                    {queuedOrder.syncStatus === 'NEEDS_REVIEW'
                      ? `Pedido por revisar · ${formatCordobas(queuedOrder.total)}`
                      : `Pedido pendiente de enviar · ${formatCordobas(queuedOrder.total)}`}
                  </span>
                  {queuedOrder.syncStatus === 'NEEDS_REVIEW' && onReviewQueuedOrder && (
                    <button
                      type="button"
                      onClick={() => onReviewQueuedOrder(queuedOrder)}
                      className="min-h-[36px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      Revisar
                    </button>
                  )}
                </div>
              ) : todayOrder ? (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200 font-semibold">
                  Con pedido · {todayOrder.orderNumber} · {formatCordobas(todayOrder.total)}
                </div>
              ) : queuedVisit ? (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 font-medium">
                  Sin pedido · pendiente de enviar ({formatNoOrderReason(queuedVisit.noOrderReason)})
                </div>
              ) : customer.visit && customer.visit.outcome === 'NO_ORDER' ? (
                <div className="p-3 rounded-xl bg-nx-surface-2 border border-nx-border-strong text-xs text-nx-ink font-medium">
                  Sin pedido · {formatNoOrderReason(customer.visit.noOrderReason)}
                  {customer.visit.visitedAt ? ` · ${formatVisitTime(customer.visit.visitedAt)}` : ''}
                </div>
              ) : null}

              {/* Datos de contacto y ubicación */}
              <div className="bg-nx-surface-2 rounded-2xl border border-nx-border p-3.5 space-y-2 text-xs text-nx-ink-2">
                {customer.contactName && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-nx-ink-2">Contacto</span>
                    <span className="font-medium text-nx-ink text-right">
                      {customer.contactName}
                    </span>
                  </div>
                )}
                {(customer.phone || customer.whatsapp) && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-nx-ink-2">Teléfono</span>
                    <span className="font-mono font-medium text-nx-ink text-right">
                      {customer.phone || customer.whatsapp}
                    </span>
                  </div>
                )}
                {customer.address && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-nx-ink-2 shrink-0">Dirección</span>
                    <span className="text-nx-ink text-right">{customer.address}</span>
                  </div>
                )}
                {customer.reference && (
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-nx-ink-2 shrink-0">Referencia</span>
                    <span className="text-nx-ink text-right">{customer.reference}</span>
                  </div>
                )}
              </div>

              {/* Botones Llamar, WhatsApp y Cómo llegar (>= 44px) */}
              <div className="grid grid-cols-3 gap-2">
                {telHref ? (
                  <a
                    href={telHref}
                    className="min-h-[44px] px-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink flex flex-col items-center justify-center gap-1 py-2"
                  >
                    <Phone size={18} weight="bold" />
                    <span>Llamar</span>
                  </a>
                ) : (
                  <span className="min-h-[44px] px-2 rounded-xl border border-nx-border bg-nx-surface-2 text-xs font-medium text-nx-ink-3 flex flex-col items-center justify-center gap-1 py-2">
                    <Phone size={18} />
                    <span>Llamar</span>
                  </span>
                )}

                {whatsappHref ? (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex flex-col items-center justify-center gap-1 py-2"
                  >
                    <WhatsappLogo size={18} weight="fill" />
                    <span>WhatsApp</span>
                  </a>
                ) : (
                  <span className="min-h-[44px] px-2 rounded-xl border border-nx-border bg-nx-surface-2 text-xs font-medium text-nx-ink-3 flex flex-col items-center justify-center gap-1 py-2">
                    <WhatsappLogo size={18} />
                    <span>WhatsApp</span>
                  </span>
                )}

                {mapsHref ? (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-2 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink flex flex-col items-center justify-center gap-1 py-2"
                  >
                    <NavigationArrow size={18} weight="bold" />
                    <span>Cómo llegar</span>
                  </a>
                ) : (
                  <span className="min-h-[44px] px-2 rounded-xl border border-nx-border bg-nx-surface-2 text-xs font-medium text-nx-ink-3 flex flex-col items-center justify-center gap-1 py-2">
                    <NavigationArrow size={18} />
                    <span>Cómo llegar</span>
                  </span>
                )}
              </div>

              {/* Resumen de crédito (solo si Finanzas está activa) */}
              {customer.creditSummary && (
                <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-nx-ink">Estado de cuenta</p>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-nx-surface-2">
                      <p className="text-nx-ink-2">Saldo</p>
                      <p className="text-sm font-semibold text-nx-ink mt-0.5">
                        {formatCordobas(customer.creditSummary.balance)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-nx-surface-2">
                      <p className="text-nx-ink-2">Límite</p>
                      <p className="text-sm font-semibold text-nx-ink mt-0.5">
                        {customer.creditSummary.creditLimit !== null
                          ? formatCordobas(customer.creditSummary.creditLimit)
                          : 'Sin límite'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-nx-surface-2">
                      <p className="text-nx-ink-2">Disponible</p>
                      <p className="text-sm font-semibold text-nx-ink mt-0.5">
                        {customer.creditSummary.available !== null
                          ? formatCordobas(customer.creditSummary.available)
                          : '—'}
                      </p>
                    </div>
                    <div
                      className={`p-2.5 rounded-xl ${
                        customer.creditSummary.overdueCount > 0 ? 'bg-red-50 dark:bg-red-950/40' : 'bg-nx-surface-2'
                      }`}
                    >
                      <p
                        className={
                          customer.creditSummary.overdueCount > 0
                            ? 'text-red-700 dark:text-red-300 font-medium'
                            : 'text-nx-ink-2'
                        }
                      >
                        Vencidos
                      </p>
                      <p
                        className={`text-sm font-semibold mt-0.5 ${
                          customer.creditSummary.overdueCount > 0 ? 'text-red-700 dark:text-red-300' : 'text-nx-ink'
                        }`}
                      >
                        {customer.creditSummary.overdueCount > 0
                          ? `${customer.creditSummary.overdueCount} · ${formatCordobas(customer.creditSummary.overdueAmount)}`
                          : 'Al día'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Acciones principales (>= 44px táctiles) */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onStartOrder(customer)}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag size={18} weight="bold" />
                  <span>{todayOrder ? 'Levantar otro pedido' : 'Levantar pedido'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setVisitError(null);
                    setSubView('no-order');
                  }}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Prohibit size={18} weight="bold" />
                  <span>Visitado sin pedido</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditError(null);
                    setSubView('edit');
                  }}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PencilSimple size={16} />
                  <span>Editar datos</span>
                </button>
              </div>
            </>
          )}

          {/* Subvista: Hoja "Visitado sin pedido" */}
          {subView === 'no-order' && (
            <form onSubmit={handleConfirmNoOrder} className="space-y-4">
              {visitError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
                  <span>{visitError}</span>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-nx-ink-2">
                  Elegí el motivo por el que no hubo pedido
                </p>
                <div className="space-y-2">
                  {NO_ORDER_REASON_OPTIONS.map((opt) => {
                    const active = selectedReason === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSelectedReason(opt.value)}
                        className={`w-full min-h-[44px] px-3.5 rounded-xl border text-left text-sm font-medium flex items-center justify-between cursor-pointer transition-colors ${
                          active
                            ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                            : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-nx-surface-2'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check size={16} weight="bold" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="visit-notes"
                  className="block text-xs font-medium text-nx-ink-2 mb-1"
                >
                  {selectedReason === 'OTHER' ? 'Detalle del motivo *' : 'Notas (opcional)'}
                </label>
                <textarea
                  id="visit-notes"
                  rows={2}
                  maxLength={500}
                  value={noOrderNotes}
                  onChange={(e) => setNoOrderNotes(e.target.value)}
                  placeholder={
                    selectedReason === 'OTHER'
                      ? 'Contanos brevemente qué pasó…'
                      : 'Observación adicional si querés dejarla…'
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink resize-none"
                />
              </div>

              {requireGpsOnVisit && (
                <p className="text-xs text-nx-ink-2 flex items-center gap-1.5">
                  <MapPin size={14} className="shrink-0" />
                  <span>Al confirmar se registrará tu ubicación actual.</span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSubView('detail')}
                  className="min-h-[48px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-sm font-medium text-nx-ink-2 cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={isSavingVisit}
                  className="min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSavingVisit && <CircleNotch size={16} className="animate-spin" />}
                  <span>Guardar visita</span>
                </button>
              </div>
            </form>
          )}

          {/* Subvista: Editar datos (solo contacto, dirección, referencia y GPS) */}
          {subView === 'edit' && (
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="edit-seller-contact"
                  className="block text-xs font-medium text-nx-ink-2 mb-1"
                >
                  Persona de contacto
                </label>
                <input
                  id="edit-seller-contact"
                  type="text"
                  maxLength={120}
                  value={editContact}
                  onChange={(e) => setEditContact(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="edit-seller-phone"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    Teléfono
                  </label>
                  <input
                    id="edit-seller-phone"
                    type="tel"
                    maxLength={30}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-seller-whatsapp"
                    className="block text-xs font-medium text-nx-ink-2 mb-1"
                  >
                    WhatsApp
                  </label>
                  <input
                    id="edit-seller-whatsapp"
                    type="tel"
                    maxLength={30}
                    value={editWhatsapp}
                    onChange={(e) => setEditWhatsapp(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-seller-address"
                  className="block text-xs font-medium text-nx-ink-2 mb-1"
                >
                  Dirección
                </label>
                <input
                  id="edit-seller-address"
                  type="text"
                  maxLength={300}
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-seller-reference"
                  className="block text-xs font-medium text-nx-ink-2 mb-1"
                >
                  Punto de referencia
                </label>
                <input
                  id="edit-seller-reference"
                  type="text"
                  maxLength={300}
                  value={editReference}
                  onChange={(e) => setEditReference(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-nx-border-strong text-sm text-nx-ink focus:outline-none focus:border-nx-ink"
                />
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  disabled={isLocating}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-nx-border-strong bg-nx-surface-2 hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isLocating ? (
                    <CircleNotch size={16} className="animate-spin" />
                  ) : (
                    <Crosshair size={16} weight="bold" />
                  )}
                  <span>Usar mi ubicación</span>
                </button>

                {editLat !== null && editLng !== null && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5">
                    <MapPin size={14} weight="fill" />
                    <span>
                      GPS: {editLat.toFixed(5)}, {editLng.toFixed(5)}
                    </span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSubView('detail')}
                  className="min-h-[48px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface text-sm font-medium text-nx-ink-2 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="min-h-[48px] px-4 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-50 text-nx-btn-primary-ink text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSavingEdit && <CircleNotch size={16} className="animate-spin" />}
                  <span>Guardar</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
