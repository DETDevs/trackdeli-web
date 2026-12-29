import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarBlank,
  CheckCircle,
  CircleNotch,
  CreditCard,
  MapPin,
  Money,
  Package,
  Phone,
  Prohibit,
  Truck,
  WarningCircle,
  X,
  ArrowsLeftRight,
} from '@phosphor-icons/react';
import toast from 'react-hot-toast';
import {
  deliverPreventaOrder,
  getCustomer,
  getMyBusiness,
  getPosBanks,
  getPosExchangeRate,
  getPreventaOrders,
  getPreventaRoutes,
  getPreventaSettings,
  markPreventaOrderNotDelivered,
  type DeliverPreorderDto,
  type PreventaNotDeliveredReason,
  type PreventaOrder,
  type SaleResponse,
} from 'api-client';
import { useAuthStore } from '../../store/auth.store';
import { useMyProducts } from '../../hooks/useMyProducts';
import { usePosShift } from '../../hooks/usePosShift';
import { usePosPolicies } from '../../hooks/usePosPolicies';
import { PreventaSubNav } from '../../components/preventa/PreventaSubNav';
import { SaleSuccessView } from '../../components/pos/cobrar/SaleSuccessView';
import {
  OverDispatchConfirmModal,
  type OverDispatchConfirmItem,
} from '../../components/preventa/OverDispatchConfirmModal';
import {
  addDaysToYmd,
  extractPreventaApiError,
  formatCordobas,
  formatHumanDateYmd,
  formatPaymentCondition,
  formatPreorderStatus,
  getManaguaTodayYmd,
  getPreorderStatusTone,
  NOT_DELIVERED_REASON_OPTIONS,
} from '../../utils/preventaFormatters';

function fmtQty(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Math.round(num * 1000) / 1000);
}

function createClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `del-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

interface DeliverLineDraft {
  itemId: string;
  productName: string;
  unitName: string;
  orderedQty: number;
  preparedQty: number;
  preparedBonusQty: number;
  deliveredQtyStr: string;
  extraMode?: 'BONUS' | 'CHARGED' | null;
  unitPrice: number;
}

function resolveDeliverLineSplit(
  line: DeliverLineDraft,
  parsedTotal: number,
  modeOverride?: 'BONUS' | 'CHARGED',
): {
  deliveredQty: number;
  deliveredBonusQty: number;
  newExcess: number;
  needsChoice: boolean;
} {
  const preparedTotal = round3(line.preparedQty + line.preparedBonusQty);
  if (parsedTotal <= preparedTotal + 0.0001) {
    if (parsedTotal >= line.preparedQty) {
      return {
        deliveredQty: line.preparedQty,
        deliveredBonusQty: round3(parsedTotal - line.preparedQty),
        newExcess: 0,
        needsChoice: false,
      };
    }
    return {
      deliveredQty: round3(parsedTotal),
      deliveredBonusQty: 0,
      newExcess: 0,
      needsChoice: false,
    };
  }
  const newExcess = round3(parsedTotal - preparedTotal);
  const effectiveMode = modeOverride ?? line.extraMode ?? null;
  if (effectiveMode === 'BONUS') {
    return {
      deliveredQty: line.preparedQty,
      deliveredBonusQty: round3(line.preparedBonusQty + newExcess),
      newExcess,
      needsChoice: false,
    };
  }
  if (effectiveMode === 'CHARGED') {
    return {
      deliveredQty: round3(line.preparedQty + newExcess),
      deliveredBonusQty: line.preparedBonusQty,
      newExcess,
      needsChoice: false,
    };
  }
  return {
    deliveredQty: line.preparedQty,
    deliveredBonusQty: line.preparedBonusQty,
    newExcess,
    needsChoice: true,
  };
}

export const PreventaEntregasPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isCajero = user?.role === 'CAJERO';
  const isSuperAdmin = user?.role === 'SUPERADMIN';

  const { data: productsData, isPreventaReadOnly } = useMyProducts(!isSuperAdmin);
  const { isOpen: isShiftOpen, shiftId, isLoading: isLoadingShift } = usePosShift(true);
  const {
    enabledPaymentMethods,
    multiCurrencyEnabled,
    requireReferenceCard,
    requireReferenceTransfer,
    requireBankCardTransfer,
  } = usePosPolicies(true);

  const todayYmd = getManaguaTodayYmd();
  const [deliveryDate, setDeliveryDate] = useState<string>(todayYmd);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [routeId, setRouteId] = useState<string>('');

  // Modal Entregar
  const [deliveringOrder, setDeliveringOrder] = useState<PreventaOrder | null>(null);
  const [deliverLines, setDeliverLines] = useState<DeliverLineDraft[]>([]);
  const [deliverCondition, setDeliverCondition] = useState<'CONTADO' | 'CREDITO'>('CONTADO');
  const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA'>(
    'EFECTIVO',
  );
  const [currency, setCurrency] = useState<'NIO' | 'USD'>('NIO');
  const [exchangeRateStr, setExchangeRateStr] = useState<string>('36.62');
  const [amountPaidStr, setAmountPaidStr] = useState<string>('');
  const [bankId, setBankId] = useState<string>('');
  const [reference, setReference] = useState<string>('');
  const [deliverNotes, setDeliverNotes] = useState<string>('');
  const [deliverClientReqId, setDeliverClientReqId] = useState<string>('');
  const [deliverError, setDeliverError] = useState<{
    message: string;
    isCreditRejection?: boolean;
  } | null>(null);
  const [pendingDeliverOverDispatch, setPendingDeliverOverDispatch] = useState<{
    items: OverDispatchConfirmItem[];
    totalBefore: number;
    totalIfBonus: number;
    totalIfCharged: number;
  } | null>(null);

  const { data: preventaSettings } = useQuery({
    queryKey: ['preventa', 'settings'],
    queryFn: () => getPreventaSettings(),
    enabled: !isCajero,
    staleTime: 30000,
    retry: false,
  });
  // 462a (Decisión #1): CAJERO solo entrega hasta lo preparado, sin sobre-despacho ni regalías nuevas
  const canOverDispatchAtDelivery =
    !isCajero && Boolean(preventaSettings?.allowOverDispatch);

  // Comprobante tras entregar (reutiliza SaleSuccessView sin modificarlo)
  const [completedSale, setCompletedSale] = useState<{
    sale: SaleResponse;
    orderNumber: string;
  } | null>(null);

  // Modal No entregado
  const [notDeliveredOrder, setNotDeliveredOrder] = useState<PreventaOrder | null>(null);
  const [notDeliveredReason, setNotDeliveredReason] =
    useState<PreventaNotDeliveredReason>('CLOSED');
  const [notDeliveredNotes, setNotDeliveredNotes] = useState<string>('');

  const { data: business } = useQuery({
    queryKey: ['business', 'me'],
    queryFn: getMyBusiness,
    staleTime: 60000,
    retry: false,
  });

  const hasCarteraCobro =
    isSuperAdmin ||
    productsData?.products?.CARTERA_COBRO?.status === 'ACTIVE' ||
    (business as any)?.hasCarteraCobro === true;

  // Rutas (solo para ENCARGADO/SUPERADMIN; para CAJERO derivamos del listado de pedidos READY)
  const { data: routesData } = useQuery({
    queryKey: ['preventa', 'routes'],
    queryFn: () => getPreventaRoutes(),
    enabled: !isCajero,
    staleTime: 30000,
    retry: false,
  });

  // Bancos y tipo de cambio POS
  const { data: banksData } = useQuery({
    queryKey: ['pos', 'banks'],
    queryFn: () => getPosBanks(),
    staleTime: 60000,
    retry: false,
  });

  const { data: exchangeRateData } = useQuery({
    queryKey: ['pos', 'exchange-rate'],
    queryFn: () => getPosExchangeRate(),
    staleTime: 60000,
    retry: false,
  });

  // Pedidos READY para entregar
  const {
    data: ordersData,
    isLoading: isLoadingOrders,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ['preventa', 'entregas', 'orders', showAllDates ? 'all' : deliveryDate],
    queryFn: () =>
      getPreventaOrders({
        status: 'READY',
        deliveryDate: showAllDates ? undefined : deliveryDate || undefined,
        limit: 100,
      }),
    staleTime: 10000,
  });

  // Datos del cliente cuando se abre el modal Entregar (para validar crédito y plazo)
  const { data: customerDetail } = useQuery({
    queryKey: ['customers', 'detail', deliveringOrder?.customerId],
    queryFn: () => getCustomer(deliveringOrder!.customerId),
    enabled: Boolean(deliveringOrder?.customerId),
    staleTime: 15000,
    retry: false,
  });

  const rawOrders = ordersData?.items || [];

  const routeOptions = useMemo(() => {
    if (!isCajero && routesData?.routes) {
      return routesData.routes.map((r) => ({ id: r.id, name: r.name }));
    }
    const map = new Map<string, string>();
    for (const o of rawOrders) {
      if (o.routeId && o.routeName) {
        map.set(o.routeId, o.routeName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [isCajero, routesData?.routes, rawOrders]);

  const filteredOrders = useMemo(() => {
    if (!routeId) return rawOrders;
    return rawOrders.filter((o) => o.routeId === routeId);
  }, [rawOrders, routeId]);

  const activeBanks = useMemo(
    () => (banksData || []).filter((b) => b.isActive !== false),
    [banksData],
  );

  const defaultExchangeRate = useMemo(() => {
    const r = Number((exchangeRateData as any)?.rate || (exchangeRateData as any)?.buyRate || 36.62);
    return Number.isFinite(r) && r > 0 ? r : 36.62;
  }, [exchangeRateData]);

  const allowedCashMethods = useMemo(() => {
    const base: Array<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA'> = [
      'EFECTIVO',
      'TARJETA',
      'TRANSFERENCIA',
    ];
    const filtered = base.filter((m) => enabledPaymentMethods.includes(m));
    return filtered.length > 0 ? filtered : base;
  }, [enabledPaymentMethods]);

  const customerAllowsCredit = useMemo(() => {
    if (!hasCarteraCobro || !deliveringOrder) return false;
    const custCond = (customerDetail as any)?.paymentCondition?.toUpperCase?.();
    if (custCond) return custCond === 'CREDITO';
    return (deliveringOrder.paymentCondition || '').toUpperCase() === 'CREDITO';
  }, [hasCarteraCobro, customerDetail, deliveringOrder]);

  const effectiveCreditTermDays = useMemo(() => {
    const fromCust = Number((customerDetail as any)?.creditTermDays);
    if (Number.isFinite(fromCust) && fromCust > 0) return fromCust;
    const fromOrder = Number(deliveringOrder?.creditTermDays);
    if (Number.isFinite(fromOrder) && fromOrder > 0) return fromOrder;
    return 30;
  }, [customerDetail, deliveringOrder]);

  // Si cargó el cliente y resulta que NO tiene crédito, forzar CONTADO
  useEffect(() => {
    if (deliveringOrder && !customerAllowsCredit && deliverCondition === 'CREDITO') {
      setDeliverCondition('CONTADO');
    }
  }, [deliveringOrder, customerAllowsCredit, deliverCondition]);

  const openDeliverModal = (order: PreventaOrder) => {
    setDeliveringOrder(order);
    setPendingDeliverOverDispatch(null);
    setDeliverLines(
      order.items.map((it) => {
        const prep = Number(it.preparedQty);
        const prepBonus = Number(it.bonusQty || 0);
        return {
          itemId: it.id,
          productName: it.productName,
          unitName: it.unitName,
          orderedQty: Number(it.orderedQty),
          preparedQty: prep,
          preparedBonusQty: prepBonus,
          deliveredQtyStr: fmtQty(round3(prep + prepBonus)),
          extraMode: null,
          unitPrice: Number(it.unitPrice),
        };
      }),
    );
    const wantsCredit =
      hasCarteraCobro && (order.paymentCondition || '').toUpperCase() === 'CREDITO';
    setDeliverCondition(wantsCredit ? 'CREDITO' : 'CONTADO');
    setPaymentMethod(allowedCashMethods[0] || 'EFECTIVO');
    setCurrency('NIO');
    setExchangeRateStr(String(defaultExchangeRate));
    setAmountPaidStr('');
    setBankId('');
    setReference('');
    setDeliverNotes('');
    setDeliverClientReqId(createClientRequestId());
    setDeliverError(null);
  };

  const deliverCalc = useMemo(() => {
    let totalNio = 0;
    let totalIfBonusNio = 0;
    let totalIfChargedNio = 0;
    let totalDeliveredUnits = 0;
    let totalChargedUnits = 0;
    let hasInvalid = false;
    let isPartial = false;
    const pendingExcessItems: OverDispatchConfirmItem[] = [];

    for (const line of deliverLines) {
      const qty = Number(line.deliveredQtyStr);
      const preparedTotal = round3(line.preparedQty + line.preparedBonusQty);
      if (
        line.deliveredQtyStr.trim() === '' ||
        !Number.isFinite(qty) ||
        qty < 0 ||
        (!canOverDispatchAtDelivery && qty > preparedTotal + 0.0001)
      ) {
        hasInvalid = true;
      } else {
        const currentSplit = resolveDeliverLineSplit(line, qty);
        const asBonus = resolveDeliverLineSplit(line, qty, 'BONUS');
        const asCharged = resolveDeliverLineSplit(line, qty, 'CHARGED');
        totalNio += Math.round(currentSplit.deliveredQty * line.unitPrice * 100) / 100;
        totalIfBonusNio += Math.round(asBonus.deliveredQty * line.unitPrice * 100) / 100;
        totalIfChargedNio += Math.round(asCharged.deliveredQty * line.unitPrice * 100) / 100;
        totalDeliveredUnits += qty;
        totalChargedUnits += currentSplit.deliveredQty;
        if (qty < preparedTotal - 0.0001) {
          isPartial = true;
        }
        if (currentSplit.needsChoice && currentSplit.newExcess > 0.0001) {
          pendingExcessItems.push({
            itemId: line.itemId,
            productName: line.productName,
            unitName: line.unitName,
            extraQty: currentSplit.newExcess,
            unitPrice: line.unitPrice,
          });
        }
      }
    }

    const roundedTotalNio = Math.round(totalNio * 100) / 100;
    const roundedIfBonusNio = Math.round(totalIfBonusNio * 100) / 100;
    const roundedIfChargedNio = Math.round(totalIfChargedNio * 100) / 100;
    const rate = Number(exchangeRateStr);
    const validRate = Number.isFinite(rate) && rate > 0 ? rate : defaultExchangeRate;
    const totalUsd = Math.round((roundedTotalNio / validRate) * 100) / 100;

    return {
      totalNio: roundedTotalNio,
      totalIfBonusNio: roundedIfBonusNio,
      totalIfChargedNio: roundedIfChargedNio,
      totalUsd,
      validRate,
      totalDeliveredUnits,
      totalChargedUnits,
      hasInvalid,
      isPartial,
      pendingExcessItems,
    };
  }, [deliverLines, exchangeRateStr, defaultExchangeRate, canOverDispatchAtDelivery]);

  const changeAmount = useMemo(() => {
    if (deliverCondition !== 'CONTADO' || paymentMethod !== 'EFECTIVO') return 0;
    const paid = Number(amountPaidStr);
    if (!Number.isFinite(paid) || paid <= 0) return 0;
    const expected = currency === 'USD' ? deliverCalc.totalUsd : deliverCalc.totalNio;
    return Math.max(0, Math.round((paid - expected) * 100) / 100);
  }, [deliverCondition, paymentMethod, amountPaidStr, currency, deliverCalc]);

  const deliverMutation = useMutation({
    mutationFn: ({ orderId, dto }: { orderId: string; dto: DeliverPreorderDto }) =>
      deliverPreventaOrder(orderId, dto),
    onSuccess: (res) => {
      toast.success(`Entrega registrada · Comprobante ${res.sale.invoiceNumber || ''}`.trim());
      setDeliveringOrder(null);
      setDeliverError(null);
      setCompletedSale({
        sale: {
          ...res.sale,
          sellerId: res.sale.sellerId || res.order.sellerId || null,
          sellerName: res.sale.sellerName || res.order.sellerName || null,
        },
        orderNumber: res.order.orderNumber,
      });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'entregas'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'bodega'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      refetchOrders();
    },
    onError: (err: any) => {
      const code = err?.response?.data?.code;
      const msg = extractPreventaApiError(err, 'No se pudo registrar la entrega.');
      const isCreditRejection =
        code === 'CREDIT_LIMIT_EXCEEDED' ||
        code === 'CREDIT_NOT_ALLOWED' ||
        code === 'CREDIT_BLOCKED' ||
        (deliverCondition === 'CREDITO' &&
          (err?.response?.status === 422 || /cr[eé]dito/i.test(msg)));
      setDeliverError({ message: msg, isCreditRejection });
    },
  });

  const notDeliveredMutation = useMutation({
    mutationFn: ({
      orderId,
      reason,
      notes,
    }: {
      orderId: string;
      reason: PreventaNotDeliveredReason;
      notes?: string;
    }) => markPreventaOrderNotDelivered(orderId, { reason, notes }),
    onSuccess: (updated) => {
      toast.success(`Pedido ${updated.orderNumber} marcado como no entregado.`);
      setNotDeliveredOrder(null);
      setNotDeliveredReason('CLOSED');
      setNotDeliveredNotes('');
      queryClient.invalidateQueries({ queryKey: ['preventa', 'entregas'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'bodega'] });
      queryClient.invalidateQueries({ queryKey: ['preventa', 'orders'] });
      refetchOrders();
    },
    onError: (err: any) => {
      toast.error(extractPreventaApiError(err, 'No se pudo registrar el pedido como no entregado.'));
    },
  });

  const executeDeliverSubmit = (modeOverride?: 'BONUS' | 'CHARGED') => {
    if (!deliveringOrder) return;
    const resolvedLines = deliverLines.map((l) => {
      const qty = Number(l.deliveredQtyStr);
      const split = resolveDeliverLineSplit(l, qty, modeOverride);
      return { line: l, split };
    });

    const effectiveTotalNio =
      Math.round(
        resolvedLines.reduce(
          (sum, r) => sum + Math.round(r.split.deliveredQty * r.line.unitPrice * 100) / 100,
          0,
        ) * 100,
      ) / 100;
    const effectiveTotalUsd =
      Math.round((effectiveTotalNio / deliverCalc.validRate) * 100) / 100;

    // #462c OK #2: si eligió "Se cobran" y el monto escrito a mano quedó menor al nuevo total,
    // NO se envía nada: vuelve al modal con el total actualizado y el aviso.
    if (
      modeOverride === 'CHARGED' &&
      deliverCondition === 'CONTADO' &&
      paymentMethod === 'EFECTIVO' &&
      amountPaidStr.trim() !== ''
    ) {
      const typedAmount = Number(amountPaidStr);
      const expectedTarget = currency === 'USD' ? effectiveTotalUsd : effectiveTotalNio;
      if (!Number.isFinite(typedAmount) || typedAmount < expectedTarget - 0.005) {
        setPendingDeliverOverDispatch(null);
        setDeliverLines((prev) =>
          prev.map((item) => {
            const q = Number(item.deliveredQtyStr);
            const prepTotal = round3(item.preparedQty + item.preparedBonusQty);
            return q > prepTotal + 0.0001
              ? { ...item, extraMode: 'CHARGED' }
              : item;
          }),
        );
        const totalLabel =
          currency === 'USD'
            ? `US$ ${effectiveTotalUsd.toFixed(2)}`
            : formatCordobas(effectiveTotalNio);
        setDeliverError({
          message: `El total a cobrar subió a ${totalLabel}. Actualizá el monto recibido para confirmar la entrega.`,
        });
        return;
      }
    }

    const selectedBank = activeBanks.find((b) => b.id === bankId);
    const dto: DeliverPreorderDto = {
      clientRequestId: deliverClientReqId || createClientRequestId(),
      items: resolvedLines.map((r) => ({
        itemId: r.line.itemId,
        deliveredQty: r.split.deliveredQty,
        deliveredBonusQty: r.split.deliveredBonusQty,
      })),
      paymentCondition: deliverCondition,
      cashRegisterId: shiftId || undefined,
      notes: deliverNotes.trim() || undefined,
    };

    if (deliverCondition === 'CONTADO') {
      dto.paymentMethod = paymentMethod;
      dto.currency = currency;
      if (currency === 'USD') {
        dto.exchangeRate = deliverCalc.validRate;
        const paidUsd = Number(amountPaidStr);
        dto.amountPaid =
          paymentMethod === 'EFECTIVO' && Number.isFinite(paidUsd) && paidUsd > 0
            ? paidUsd
            : effectiveTotalUsd;
      } else {
        const paidNio = Number(amountPaidStr);
        dto.amountPaid =
          paymentMethod === 'EFECTIVO' && Number.isFinite(paidNio) && paidNio > 0
            ? paidNio
            : effectiveTotalNio;
      }
      if (paymentMethod === 'TARJETA' || paymentMethod === 'TRANSFERENCIA') {
        if (selectedBank) {
          dto.bankId = selectedBank.id;
          dto.bankName = selectedBank.name;
        }
        if (reference.trim()) {
          dto.reference = reference.trim();
        }
      }
    }

    setPendingDeliverOverDispatch(null);
    deliverMutation.mutate({ orderId: deliveringOrder.id, dto });
  };

  const handleConfirmDeliver = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveringOrder) return;
    setDeliverError(null);

    if (deliverCalc.hasInvalid) {
      setDeliverError({
        message: canOverDispatchAtDelivery
          ? 'Revisá las cantidades entregadas: cada línea debe ser 0 o mayor.'
          : 'Revisá las cantidades entregadas: cada línea debe estar entre 0 y lo preparado.',
      });
      return;
    }

    if (deliverCalc.totalDeliveredUnits <= 0) {
      setDeliverError({
        message: 'No se entregó nada. Usá "No entregado" si el pedido no se pudo entregar.',
      });
      return;
    }

    if (deliverCondition === 'CONTADO' && !isShiftOpen) {
      setDeliverError({
        message: 'Abrí caja para registrar entregas de contado.',
      });
      return;
    }

    if (deliverCondition === 'CONTADO') {
      if (
        (paymentMethod === 'TARJETA' && requireReferenceCard && !reference.trim()) ||
        (paymentMethod === 'TRANSFERENCIA' && requireReferenceTransfer && !reference.trim())
      ) {
        setDeliverError({
          message: 'Ingresá el número de referencia del pago.',
        });
        return;
      }
      if (
        (paymentMethod === 'TARJETA' || paymentMethod === 'TRANSFERENCIA') &&
        requireBankCardTransfer &&
        activeBanks.length > 0 &&
        !bankId
      ) {
        setDeliverError({
          message: 'Seleccioná el banco del pago.',
        });
        return;
      }
    }

    if (deliverCalc.pendingExcessItems.length > 0) {
      setPendingDeliverOverDispatch({
        items: deliverCalc.pendingExcessItems,
        totalBefore: Number(deliveringOrder.total),
        totalIfBonus: deliverCalc.totalIfBonusNio,
        totalIfCharged: deliverCalc.totalIfChargedNio,
      });
      return;
    }

    executeDeliverSubmit();
  };

  const handleConfirmNotDelivered = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notDeliveredOrder) return;
    if (notDeliveredReason === 'OTHER' && !notDeliveredNotes.trim()) {
      toast.error('Explicá el motivo cuando seleccionás "Otro".');
      return;
    }
    notDeliveredMutation.mutate({
      orderId: notDeliveredOrder.id,
      reason: notDeliveredReason,
      notes: notDeliveredNotes.trim() || undefined,
    });
  };

  const receiptBusinessInfo = useMemo(
    () => ({
      name: business?.name || (user as any)?.business?.name || 'Tu negocio',
      taxId: (business as any)?.ruc || (business as any)?.taxId || undefined,
      phone: (business as any)?.phone || undefined,
      address: (business as any)?.address || undefined,
      logoUrl: (business as any)?.logoUrl || undefined,
    }),
    [business, user],
  );

  // Si acabamos de completar una entrega, mostrar el comprobante normal reutilizando SaleSuccessView sin modificarlo
  if (completedSale) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle size={18} weight="fill" className="text-emerald-600 dark:text-emerald-300 shrink-0" />
            <span>Entrega registrada para el pedido {completedSale.orderNumber}</span>
          </div>
          <button
            type="button"
            onClick={() => setCompletedSale(null)}
            className="px-3 py-1.5 rounded-lg bg-nx-surface border border-emerald-300 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 font-semibold cursor-pointer"
          >
            Volver a entregas
          </button>
        </div>

        <SaleSuccessView
          sale={completedSale.sale}
          businessInfo={receiptBusinessInfo}
          cashierName={user?.name || undefined}
          primaryActionLabel="Volver a entregas"
          onNewSale={() => setCompletedSale(null)}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {!isCajero ? (
        <PreventaSubNav
          subtitle="Cuando regrese el camión, registrá qué recibió cada cliente y cómo pagó. Así se genera el comprobante normal de venta."
          isReadOnly={isPreventaReadOnly}
        />
      ) : (
        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-semibold text-nx-ink leading-tight">
            Entregas de preventa
          </h1>
          <p className="text-[13px] text-nx-ink-2">
            Cuando regrese el camión, registrá qué recibió cada cliente y cómo pagó. Así se genera el comprobante normal de venta.
          </p>
        </div>
      )}

      {/* Aviso de caja cerrada si el usuario no tiene turno abierto */}
      {!isLoadingShift && !isShiftOpen && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <WarningCircle size={18} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
            <span className="font-semibold">
              Abrí caja para registrar entregas de contado.
            </span>
          </div>
          <Link
            to="/pos/cash-registers"
            className="px-3.5 py-2 rounded-lg bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink font-semibold text-xs"
          >
            Ir a Caja y Turnos
          </Link>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label
              htmlFor="entregas-delivery-date"
              className="block text-xs font-semibold text-nx-ink-2"
            >
              Fecha de entrega
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="relative">
                <CalendarBlank
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-nx-ink-3 pointer-events-none"
                />
                <input
                  id="entregas-delivery-date"
                  type="date"
                  value={deliveryDate}
                  disabled={showAllDates}
                  onChange={(e) => {
                    setShowAllDates(false);
                    setDeliveryDate(e.target.value);
                  }}
                  className="pl-9 pr-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink disabled:bg-nx-surface-2 disabled:text-nx-ink-3"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAllDates(false);
                  setDeliveryDate(todayYmd);
                }}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  !showAllDates && deliveryDate === todayYmd
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                }`}
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAllDates(false);
                  setDeliveryDate(addDaysToYmd(todayYmd, 1));
                }}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  !showAllDates && deliveryDate === addDaysToYmd(todayYmd, 1)
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                }`}
              >
                Mañana
              </button>
              <button
                type="button"
                onClick={() => setShowAllDates((prev) => !prev)}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  showAllDates
                    ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                    : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                }`}
              >
                Todas las fechas
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="entregas-route-filter"
              className="block text-xs font-semibold text-nx-ink-2"
            >
              Ruta
            </label>
            <select
              id="entregas-route-filter"
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink min-w-[170px]"
            >
              <option value="">Todas las rutas</option>
              {routeOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-xs font-medium text-nx-ink-2">
          <span className="font-bold text-nx-ink">{filteredOrders.length}</span>{' '}
          {filteredOrders.length === 1 ? 'pedido listo para entregar' : 'pedidos listos para entregar'}
        </div>
      </div>

      {/* Aviso discreto arriba de la lista */}
      <div className="px-3.5 py-2.5 rounded-xl bg-nx-surface-2/90 border border-nx-border text-xs text-nx-ink-2 flex items-center gap-2">
        <Truck size={15} weight="bold" className="text-nx-ink-2 shrink-0" />
        <span>Confirmá la entrega solo cuando el camión regrese.</span>
      </div>

      {/* Lista de pedidos listos para entregar */}
      {isLoadingOrders ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-12 flex items-center justify-center gap-2 text-xs text-nx-ink-2">
          <CircleNotch size={18} className="animate-spin" />
          <span>Cargando pedidos listos…</span>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-nx-surface rounded-2xl border border-nx-border-strong p-12 text-center space-y-2">
          <Truck size={32} className="text-nx-ink-3 mx-auto" />
          <p className="text-sm font-semibold text-nx-ink">
            No hay pedidos listos para entregar
          </p>
          <p className="text-xs text-nx-ink-2">
            Los pedidos aparecen acá cuando bodega los marca como &ldquo;Listo&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredOrders.map((order) => (
            <div
              key={order.id}
              className="bg-nx-surface rounded-2xl border border-nx-border-strong p-4 flex flex-col justify-between gap-4 shadow-2xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-nx-ink font-mono">
                        {order.orderNumber}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getPreorderStatusTone(
                          order.status,
                        )}`}
                      >
                        {formatPreorderStatus(order.status)}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-nx-ink mt-1">
                      {order.customer?.name || 'Cliente'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold text-nx-ink font-mono">
                      {formatCordobas(order.total)}
                    </p>
                    <p className="text-xs text-nx-ink-2">
                      {formatPaymentCondition(order.paymentCondition)}
                      {order.paymentCondition === 'CREDITO' && order.creditTermDays
                        ? ` · ${order.creditTermDays} días`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="text-xs text-nx-ink-2 space-y-1">
                  <p>
                    <span className="font-semibold text-nx-ink-2">Entrega:</span>{' '}
                    {formatHumanDateYmd(order.deliveryDate)} ({order.deliveryDate})
                  </p>
                  <p>
                    <span className="font-semibold text-nx-ink-2">Ruta:</span>{' '}
                    {order.routeName || 'Sin ruta'} ·{' '}
                    <span className="font-semibold text-nx-ink-2">Vendedor:</span>{' '}
                    {order.sellerName}
                  </p>
                  {order.customer?.address && (
                    <p className="flex items-start gap-1.5">
                      <MapPin size={14} className="text-nx-ink-3 shrink-0 mt-0.5" />
                      <span>{order.customer.address}</span>
                    </p>
                  )}
                  {order.customer?.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone size={14} className="text-nx-ink-3 shrink-0" />
                      <span>{order.customer.phone}</span>
                    </p>
                  )}
                </div>

                {/* Resumen de líneas */}
                <div className="bg-nx-surface-2 rounded-xl border border-nx-border p-2.5 space-y-1 text-xs">
                  {order.items.slice(0, 3).map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2">
                      <span className="text-nx-ink-2 truncate">
                        {fmtQty(round3(Number(it.preparedQty) + Number(it.bonusQty || 0)))} {it.unitName} · {it.productName}
                        {Number(it.bonusQty || 0) > 0
                          ? ` (+${fmtQty(it.bonusQty)} regalía)`
                          : ''}
                      </span>
                      <span className="font-mono font-semibold text-nx-ink shrink-0">
                        {formatCordobas(it.lineTotal)}
                      </span>
                    </div>
                  ))}
                  {order.items.length > 3 && (
                    <p className="text-xs text-nx-ink-2 font-medium pt-0.5">
                      +{order.items.length - 3} productos más
                    </p>
                  )}
                </div>
              </div>

              {/* Acciones */}
              {!isPreventaReadOnly && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-nx-border">
                  <button
                    type="button"
                    onClick={() => {
                      setNotDeliveredOrder(order);
                      setNotDeliveredReason('CLOSED');
                      setNotDeliveredNotes('');
                    }}
                    className="py-2.5 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-nx-ink-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Prohibit size={15} weight="bold" />
                    <span>No entregado</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDeliverModal(order)}
                    className="py-2.5 px-3 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle size={15} weight="bold" />
                    <span>Entregar</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal: Entregar pedido */}
      {deliveringOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar entrega"
        >
          <form
            onSubmit={handleConfirmDeliver}
            className="bg-nx-surface w-full max-w-2xl max-h-[92vh] rounded-2xl border border-nx-border-strong shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-nx-border flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-nx-ink">
                  Registrar entrega · {deliveringOrder.orderNumber}
                </h2>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  Registrá lo que recibió el cliente cuando regrese el camión.
                </p>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  {deliveringOrder.customer?.name || 'Cliente'} · Ruta:{' '}
                  {deliveringOrder.routeName || 'Sin ruta'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeliveringOrder(null)}
                aria-label="Cerrar modal de entrega"
                className="p-2 rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 cursor-pointer"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Líneas con cantidad "Entregado" editable */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-nx-ink-2">
                    {canOverDispatchAtDelivery
                      ? 'Cantidad que recibió el cliente'
                      : 'Cantidad que recibió el cliente (0 a lo preparado)'}
                  </h3>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-nx-ink-2">
                      Si recibió menos, queda como entrega parcial y lo que regresó en el camión vuelve al inventario.
                    </span>
                    {deliverCalc.isPartial && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800/60">
                        Entrega parcial
                      </span>
                    )}
                  </div>
                </div>

                <div className="border border-nx-border-strong rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-nx-surface-2 border-b border-nx-border-strong text-nx-ink-2 font-semibold">
                        <th className="py-2.5 px-3">Producto</th>
                        <th className="py-2.5 px-3 text-right">Sale</th>
                        <th className="py-2.5 px-3 text-right w-28">Entregado</th>
                        <th className="py-2.5 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-nx-border">
                      {deliverLines.map((line, idx) => {
                        const qty = Number(line.deliveredQtyStr);
                        const preparedTotal = round3(
                          line.preparedQty + line.preparedBonusQty,
                        );
                        const valid =
                          line.deliveredQtyStr.trim() !== '' &&
                          Number.isFinite(qty) &&
                          qty >= 0 &&
                          (canOverDispatchAtDelivery || qty <= preparedTotal + 0.0001);
                        const split = valid
                          ? resolveDeliverLineSplit(line, qty)
                          : { deliveredQty: 0, deliveredBonusQty: 0, newExcess: 0, needsChoice: false };
                        const sub = valid
                          ? Math.round(split.deliveredQty * line.unitPrice * 100) / 100
                          : 0;
                        return (
                          <tr key={line.itemId}>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-semibold text-nx-ink">{line.productName}</p>
                                {line.preparedBonusQty > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                                    +{fmtQty(line.preparedBonusQty)} regalía
                                  </span>
                                )}
                                {line.extraMode === 'CHARGED' && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-xs font-semibold">
                                    Extra cobrado
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-nx-ink-2">
                                {line.unitName} · {formatCordobas(line.unitPrice)}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-nx-ink-2">
                              {fmtQty(preparedTotal)}
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                max={canOverDispatchAtDelivery ? undefined : preparedTotal}
                                data-testid={`deliver-qty-input-${line.itemId}`}
                                aria-label={`Cantidad entregada de ${line.productName}`}
                                value={line.deliveredQtyStr}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDeliverError(null);
                                  setDeliverLines((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, deliveredQtyStr: val, extraMode: null }
                                        : item,
                                    ),
                                  );
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg border text-right font-mono text-xs font-semibold focus:outline-none ${
                                  valid
                                    ? 'border-nx-border-strong focus:border-nx-ink'
                                    : 'border-red-400 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
                                }`}
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-nx-ink">
                              {formatCordobas(sub)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Total a cobrar */}
              <div className="rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-nx-ink-3">Total a cobrar</p>
                  {deliverCalc.isPartial && (
                    <p className="text-xs text-teal-300 mt-0.5">
                      Lo no entregado vuelve al inventario automáticamente.
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold font-mono">
                    {formatCordobas(deliverCalc.totalNio)}
                  </p>
                  {deliverCondition === 'CONTADO' && currency === 'USD' && (
                    <p className="text-xs text-nx-ink-3 font-mono">
                      US$ {deliverCalc.totalUsd.toFixed(2)} (TC {deliverCalc.validRate})
                    </p>
                  )}
                </div>
              </div>

              {/* Condición de pago */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-nx-ink-2">Condición de pago</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeliverCondition('CONTADO');
                      setDeliverError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      deliverCondition === 'CONTADO'
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                        : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                    }`}
                  >
                    Contado
                  </button>
                  <button
                    type="button"
                    disabled={!customerAllowsCredit}
                    onClick={() => {
                      setDeliverCondition('CREDITO');
                      setDeliverError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      deliverCondition === 'CREDITO'
                        ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                        : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                    }`}
                  >
                    Crédito
                    {customerAllowsCredit ? ` (${effectiveCreditTermDays} días)` : ''}
                  </button>
                </div>

                {deliverCondition === 'CREDITO' && customerAllowsCredit && (
                  <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/60 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                    <p className="font-semibold">
                      Entrega a crédito · Plazo: {effectiveCreditTermDays} días
                    </p>
                    <p>
                      Al confirmar se creará la cuenta por cobrar en Finanzas por{' '}
                      <strong>{formatCordobas(deliverCalc.totalNio)}</strong>.
                    </p>
                  </div>
                )}

                {deliverCondition === 'CONTADO' && (
                  <div className="space-y-3 p-4 rounded-xl bg-nx-surface-2 border border-nx-border">
                    {!isShiftOpen && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          <WarningCircle size={16} weight="fill" className="text-amber-600 dark:text-amber-300 shrink-0" />
                          <span>Abrí caja para registrar entregas de contado.</span>
                        </div>
                        <Link
                          to="/pos/cash-registers"
                          className="underline font-semibold shrink-0"
                        >
                          Abrir caja
                        </Link>
                      </div>
                    )}

                    {/* Método de pago */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-nx-ink-2">Método de pago</p>
                      <div className="grid grid-cols-3 gap-2">
                        {allowedCashMethods.map((m) => {
                          const Icon =
                            m === 'EFECTIVO'
                              ? Money
                              : m === 'TARJETA'
                              ? CreditCard
                              : ArrowsLeftRight;
                          const label =
                            m === 'EFECTIVO'
                              ? 'Efectivo'
                              : m === 'TARJETA'
                              ? 'Tarjeta'
                              : 'Transferencia';
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setPaymentMethod(m)}
                              className={`py-2.5 px-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                                paymentMethod === m
                                  ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                                  : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                              }`}
                            >
                              <Icon size={15} weight="bold" />
                              <span>{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Moneda y tipo de cambio */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-nx-ink-2">
                          Moneda
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setCurrency('NIO')}
                            className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                              currency === 'NIO'
                                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                                : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
                            }`}
                          >
                            Córdobas (C$)
                          </button>
                          <button
                            type="button"
                            disabled={!multiCurrencyEnabled && !exchangeRateData}
                            onClick={() => setCurrency('USD')}
                            className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-45 ${
                              currency === 'USD'
                                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                                : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong'
                            }`}
                          >
                            Dólares (US$)
                          </button>
                        </div>
                      </div>

                      {currency === 'USD' && (
                        <div className="space-y-1">
                          <label
                            htmlFor="deliver-exchange-rate"
                            className="block text-xs font-semibold text-nx-ink-2"
                          >
                            Tipo de cambio
                          </label>
                          <input
                            id="deliver-exchange-rate"
                            type="number"
                            step="any"
                            min={1}
                            value={exchangeRateStr}
                            onChange={(e) => setExchangeRateStr(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono font-semibold focus:outline-none focus:border-nx-ink"
                          />
                        </div>
                      )}
                    </div>

                    {/* Monto recibido (Efectivo) */}
                    {paymentMethod === 'EFECTIVO' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label
                            htmlFor="deliver-amount-paid"
                            className="block text-xs font-semibold text-nx-ink-2"
                          >
                            Recibido ({currency === 'USD' ? 'US$' : 'C$'})
                          </label>
                          <input
                            id="deliver-amount-paid"
                            type="number"
                            step="any"
                            min={0}
                            value={amountPaidStr}
                            onChange={(e) => setAmountPaidStr(e.target.value)}
                            placeholder={
                              currency === 'USD'
                                ? deliverCalc.totalUsd.toFixed(2)
                                : deliverCalc.totalNio.toFixed(2)
                            }
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono font-semibold focus:outline-none focus:border-nx-ink"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="block text-xs font-semibold text-nx-ink-2">
                            Cambio
                          </span>
                          <div className="px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-mono font-bold text-nx-ink">
                            {currency === 'USD'
                              ? `US$ ${changeAmount.toFixed(2)}`
                              : formatCordobas(changeAmount)}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Banco y referencia (Tarjeta / Transferencia) */}
                    {(paymentMethod === 'TARJETA' || paymentMethod === 'TRANSFERENCIA') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeBanks.length > 0 && (
                          <div className="space-y-1">
                            <label
                              htmlFor="deliver-bank"
                              className="block text-xs font-semibold text-nx-ink-2"
                            >
                              Banco{requireBankCardTransfer ? ' *' : ''}
                            </label>
                            <select
                              id="deliver-bank"
                              value={bankId}
                              onChange={(e) => setBankId(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs font-medium text-nx-ink focus:outline-none focus:border-nx-ink"
                            >
                              <option value="">Seleccionar banco</option>
                              {activeBanks.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className="space-y-1">
                          <label
                            htmlFor="deliver-reference"
                            className="block text-xs font-semibold text-nx-ink-2"
                          >
                            Referencia
                            {(paymentMethod === 'TARJETA' && requireReferenceCard) ||
                            (paymentMethod === 'TRANSFERENCIA' && requireReferenceTransfer)
                              ? ' *'
                              : ''}
                          </label>
                          <input
                            id="deliver-reference"
                            type="text"
                            maxLength={80}
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Ej.: Últimos 4 dígitos o comprobante"
                            className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs focus:outline-none focus:border-nx-ink"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Notas opcionales */}
              <div className="space-y-1">
                <label
                  htmlFor="deliver-notes"
                  className="block text-xs font-semibold text-nx-ink-2"
                >
                  Notas de entrega (opcional)
                </label>
                <input
                  id="deliver-notes"
                  type="text"
                  maxLength={300}
                  value={deliverNotes}
                  onChange={(e) => setDeliverNotes(e.target.value)}
                  placeholder="Ej. Camión M 123, chofer Juan"
                  className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs focus:outline-none focus:border-nx-ink"
                />
              </div>

              {/* Error del API (incluye botón para pasar a contado si se rechazó crédito) */}
              {deliverError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-900 dark:text-red-200 text-xs space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <WarningCircle size={17} weight="fill" className="text-red-600 dark:text-red-300 shrink-0 mt-0.5" />
                    <p className="font-medium leading-relaxed">{deliverError.message}</p>
                  </div>
                  {deliverError.isCreditRejection && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeliverCondition('CONTADO');
                        setDeliverError(null);
                        setDeliverClientReqId(createClientRequestId());
                      }}
                      className="px-3.5 py-2 rounded-lg bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink text-xs font-semibold cursor-pointer"
                    >
                      Cambiar a contado
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeliveringOrder(null)}
                className="px-4 py-2.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  deliverMutation.isPending ||
                  deliverCalc.hasInvalid ||
                  deliverCalc.totalDeliveredUnits <= 0 ||
                  (deliverCondition === 'CONTADO' && !isShiftOpen)
                }
                className="px-4 py-2.5 rounded-xl bg-nx-btn-primary-bg hover:opacity-90 disabled:opacity-45 text-nx-btn-primary-ink text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {deliverMutation.isPending ? (
                  <CircleNotch size={15} className="animate-spin" />
                ) : (
                  <Package size={15} weight="bold" />
                )}
                <span>Confirmar entrega ({formatCordobas(deliverCalc.totalNio)})</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: No entregado */}
      {notDeliveredOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Marcar como no entregado"
        >
          <form
            onSubmit={handleConfirmNotDelivered}
            className="bg-nx-surface w-full max-w-md rounded-2xl border border-nx-border-strong shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-nx-border flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-nx-ink">No entregado</h2>
                <p className="text-xs text-nx-ink-2 mt-0.5">
                  {notDeliveredOrder.orderNumber} · {notDeliveredOrder.customer?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotDeliveredOrder(null)}
                aria-label="Cerrar modal"
                className="p-2 rounded-xl text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 cursor-pointer"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-nx-ink-2">¿Por qué no se entregó?</p>
                <div className="grid grid-cols-2 gap-2">
                  {NOT_DELIVERED_REASON_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setNotDeliveredReason(opt.value)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                        notDeliveredReason === opt.value
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="not-delivered-notes"
                  className="block text-xs font-semibold text-nx-ink-2"
                >
                  Detalle {notDeliveredReason === 'OTHER' ? '(obligatorio)' : '(opcional)'}
                </label>
                <textarea
                  id="not-delivered-notes"
                  rows={3}
                  maxLength={400}
                  value={notDeliveredNotes}
                  onChange={(e) => setNotDeliveredNotes(e.target.value)}
                  placeholder={
                    notDeliveredReason === 'OTHER'
                      ? 'Explicá brevemente qué pasó…'
                      : 'Comentario adicional…'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-nx-border-strong bg-nx-surface text-xs focus:outline-none focus:border-nx-ink resize-none"
                />
              </div>

              <p className="text-xs text-nx-ink-2">
                Usalo si el cliente no recibió nada. El producto vuelve al inventario.
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-nx-border bg-nx-surface-2/70 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotDeliveredOrder(null)}
                className="px-4 py-2.5 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink-2 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={notDeliveredMutation.isPending}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {notDeliveredMutation.isPending && (
                  <CircleNotch size={14} className="animate-spin" />
                )}
                <span>Confirmar no entregado</span>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Modal de confirmación: Regalía o Se cobran al despachar más en entrega (#462c) */}
      <OverDispatchConfirmModal
        isOpen={Boolean(pendingDeliverOverDispatch)}
        items={pendingDeliverOverDispatch?.items || []}
        totalBefore={pendingDeliverOverDispatch?.totalBefore ?? 0}
        totalIfBonus={pendingDeliverOverDispatch?.totalIfBonus ?? 0}
        totalIfCharged={pendingDeliverOverDispatch?.totalIfCharged ?? 0}
        isSubmitting={deliverMutation.isPending}
        onChooseBonus={() => executeDeliverSubmit('BONUS')}
        onChooseCharged={() => executeDeliverSubmit('CHARGED')}
        onCancel={() => setPendingDeliverOverDispatch(null)}
      />
    </div>
  );
};
