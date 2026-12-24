import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  X,
  Money,
  CreditCard,
  ArrowsLeftRight,
  CircleNotch,
  WarningCircle,
  Receipt,
  Plus,
  Trash,
  ShieldCheck,
  CheckCircle,
  ArrowsClockwise,
  User,
  PushPin,
} from '@phosphor-icons/react';
import {
  getPosExchangeRate,
  getPosBanks,
  getPosStaffOptions,
  getPosChannelDrivers,
  getCustomer,
  updateCustomer,
  type PosBankItem,
  type PosStaffOption,
  type PosChannelDriver,
  type CreateSalePaymentPayload,
  type CreateSaleTipPayload,
  type CreditPlanPayload,
} from 'api-client';
import { useAuthStore } from '../../../store/auth.store';
import { usePosCartStore } from '../../../store/posCart.store';
import { formatCurrency } from '../../../utils/formatters';
import { calculateTipFromTotal, type CalculatedSaleSummary } from '../../../utils/saleCalculation';
import { usePosPolicies } from '../../../hooks/usePosPolicies';
import {
  computeCreditPlanPreview,
  getDefaultFirstDueDate,
  formatCalendarDate,
  type CreditPlanPreviewResult,
} from '../../../utils/creditPlan';
import { CustomerSelector, type SelectedCustomerData } from './CustomerSelector';
import { DeliveryCheckoutFields } from './DeliveryCheckoutFields';
import { ManagerApprovalModal } from './ManagerApprovalModal';

export interface FinalPaymentSubmission {
  method: 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'CREDITO' | 'MIXTO';
  amountPaid: number;
  amountTendered?: number;
  change?: number;
  reference?: string;
  bankId?: string;
  bankName?: string;
  currency?: string;
  exchangeRate?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerRuc?: string;
  deliveryFee?: number;
  deliveryAddress?: string;
  deliveryPhone?: string;
  deliveryReference?: string;
  deliveryDriverId?: string;
  notes?: string;
  creditDueDate?: string;
  creditPlan?: CreditPlanPayload;
  approvalToken?: string;
  discountApprovalToken?: string;
  payments: CreateSalePaymentPayload[];
  tip?: CreateSaleTipPayload;
  sellerId?: string;
  sellerName?: string;
  clientGeneratedId: string;
}

export interface PaymentModalTableContext {
  tableNumber: string;
  zoneName?: string | null;
  waiterName?: string | null;
  tipMode?: 'NONE' | 'PERCENT' | 'CUSTOM' | string | null;
  tipPercent?: number | null;
  tipAmount?: number | null;
  tipCurrency?: 'NIO' | 'USD' | string | null;
}

export interface PaymentModalTargetSubAccount {
  id: string;
  label: string;
  tipMode?: 'NONE' | 'PERCENT' | 'CUSTOM' | string | null;
  tipPercent?: number | null;
  tipAmount?: number | null;
  tipCurrency?: 'NIO' | 'USD' | string | null;
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  total: number;
  subtotal: number;
  discountAmount: number;
  calcSummary?: CalculatedSaleSummary;
  onSubmitSale: (paymentData: FinalPaymentSubmission) => Promise<void>;
  isSubmitting: boolean;
  errorMessage?: string | null;
  fallbackNotice?: string | null;
  onReloadProducts?: () => void;
  userRole?: string;
  carteraActive?: boolean;
  posVertical?: string;
  deliveryChannelEnabled?: boolean;
  deliveryRequireDriver?: boolean;
  channel?: string;
  lockChannel?: boolean;
  initialCustomer?: SelectedCustomerData | null;
  sourceQuoteNumber?: string | null;
  isQuoteOfflineBlocked?: boolean;
  tableContext?: PaymentModalTableContext | null;
  targetSubAccount?: PaymentModalTargetSubAccount | null;
}

interface MixedPaymentLine {
  id: string;
  method: 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA';
  currency: 'NIO' | 'USD';
  amountStr: string;
  amountTenderedStr: string;
  reference: string;
  bankId: string;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  total,
  calcSummary,
  onSubmitSale,
  isSubmitting,
  errorMessage,
  fallbackNotice = null,
  onReloadProducts,
  userRole = 'CAJERO',
  carteraActive = true,
  posVertical = 'RETAIL',
  deliveryChannelEnabled = false,
  deliveryRequireDriver = false,
  channel = 'MOSTRADOR',
  lockChannel = false,
  initialCustomer = null,
  sourceQuoteNumber = null,
  isQuoteOfflineBlocked = false,
  tableContext = null,
  targetSubAccount = null,
}) => {
  const isTableMode = Boolean(tableContext);
  const effectiveChannel = lockChannel || isTableMode ? 'MOSTRADOR' : channel;
  const deliveryFee = usePosCartStore((s) => s.deliveryFee);
  const deliveryAddress = usePosCartStore((s) => s.deliveryAddress);
  const deliveryPhone = usePosCartStore((s) => s.deliveryPhone);
  const deliveryReference = usePosCartStore((s) => s.deliveryReference);
  const deliveryDriverId = usePosCartStore((s) => s.deliveryDriverId);
  const setDeliveryFee = usePosCartStore((s) => s.setDeliveryFee);
  const setDeliveryAddress = usePosCartStore((s) => s.setDeliveryAddress);
  const setDeliveryPhone = usePosCartStore((s) => s.setDeliveryPhone);
  const setDeliveryReference = usePosCartStore((s) => s.setDeliveryReference);
  const setDeliveryDriverId = usePosCartStore((s) => s.setDeliveryDriverId);

  const [drivers, setDrivers] = useState<PosChannelDriver[]>([]);
  const [isLoadingDrivers, setIsLoadingDrivers] = useState(false);
  const {
    enabledPaymentMethods,
    multiCurrencyEnabled,
    requireReferenceCard,
    requireReferenceTransfer,
    requireBankCardTransfer,
    creditInterestEnabled,
    creditInterestType,
    creditInterestRate,
    creditMaxInstallments,
    creditAllowedFrequencies,
    creditLimitOverrideRequiresApproval,
    tipEnabled,
    tipDefaultPercent,
  } = usePosPolicies(isOpen);

  const authUser = useAuthStore((state) => state.user);
  const pinnedSellerStorageKey = `pos_web_pinned_seller_${authUser?.businessId || 'default'}`;
  const [staffOptions, setStaffOptions] = useState<PosStaffOption[]>([]);
  const [pinDirectSeller, setPinDirectSeller] = useState<boolean>(() => {
    try {
      return Boolean(sessionStorage.getItem(pinnedSellerStorageKey));
    } catch {
      return false;
    }
  });
  const [directSellerId, setDirectSellerId] = useState<string>(() => {
    try {
      return sessionStorage.getItem(pinnedSellerStorageKey) || '';
    } catch {
      return '';
    }
  });

  // Cliente seleccionado (por defecto Consumidor final)
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomerData>({
    id: null,
    name: 'Consumidor final',
  });

  // Modalidad principal de cobro
  const [activeTab, setActiveTab] = useState<'SIMPLE' | 'MIXTO'>('SIMPLE');
  const [singleMethod, setSingleMethod] = useState<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'CREDITO'>('EFECTIVO');

  // Multimoneda (USD)
  const [currency, setCurrency] = useState<'NIO' | 'USD'>('NIO');
  const [exchangeRate, setExchangeRate] = useState<number>(36.6242);
  // exchange rate loading handled inline

  // Bancos disponibles para tarjeta / transferencia
  const [banks, setBanks] = useState<PosBankItem[]>([]);
  const [selectedBankId, setSelectedBankId] = useState<string>('');

  // Efectivo
  const [amountTenderedStr, setAmountTenderedStr] = useState<string>('');

  // Referencias para tarjeta y transferencia
  const [reference, setReference] = useState('');

  // Notas de la venta
  const [notes, setNotes] = useState('');

  // Líneas de Pago Mixto
  const [mixedLines, setMixedLines] = useState<MixedPaymentLine[]>([]);

  // Configuración de Crédito
  const [creditMode, setCreditMode] = useState<'SINGLE' | 'INSTALLMENTS'>('INSTALLMENTS');
  const [singleDueDate, setSingleDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().split('T')[0];
  });
  const [creditInstallmentsCount, setCreditInstallmentsCount] = useState<number>(4);
  const [creditFrequency, setCreditFrequency] = useState<'SEMANAL' | 'QUINCENAL' | 'MENSUAL'>('QUINCENAL');
  const [creditFirstDueDate, setCreditFirstDueDate] = useState<string>(() => {
    return getDefaultFirstDueDate('QUINCENAL');
  });
  const [creditPrimaStr, setCreditPrimaStr] = useState<string>('0');

  // Autorización de encargado (Override de límite de crédito)
  const [approvalToken, setApprovalToken] = useState<string | null>(null);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);

  // Clave de Idempotencia por intento (se mantiene en reintentos mientras el modal esté abierto)
  const idempotencyKeyRef = useRef<string>('');

  // Propina voluntaria
  const [tipMode, setTipMode] = useState<'NONE' | 'PERCENT' | 'CUSTOM'>('NONE');
  const [activeTipPercent, setActiveTipPercent] = useState<number>(tipDefaultPercent);
  const [tipMethod, setTipMethod] = useState<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA'>('EFECTIVO');
  const [tipCurrency, setTipCurrency] = useState<'NIO' | 'USD'>('NIO');
  const [tipCustomAmountStr, setTipCustomAmountStr] = useState<string>('');
  const [tipBankId, setTipBankId] = useState<string>('');
  const [tipReference, setTipReference] = useState<string>('');

  const [localError, setLocalError] = useState<string | null>(null);
  const wasOpenRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);

  const savedTableTip = useMemo(() => {
    if (!isTableMode) return null;
    if (targetSubAccount?.tipMode && targetSubAccount.tipMode !== 'NONE') {
      return targetSubAccount;
    }
    if (!targetSubAccount && tableContext?.tipMode && tableContext.tipMode !== 'NONE') {
      return tableContext;
    }
    return null;
  }, [isTableMode, targetSubAccount, tableContext]);

  const tipBlockedByChannel = ['PEDIDOSYA', 'DOMICILIO', 'WHATSAPP'].includes(effectiveChannel);
  const canOfferTip = Boolean((tipEnabled || savedTableTip) && !tipBlockedByChannel);

  // Cargar repartidores si el canal es DOMICILIO y el negocio exige repartidor
  useEffect(() => {
    if (isOpen && effectiveChannel === 'DOMICILIO' && deliveryRequireDriver) {
      setIsLoadingDrivers(true);
      getPosChannelDrivers()
        .then((list) => setDrivers(list || []))
        .catch(() => setDrivers([]))
        .finally(() => setIsLoadingDrivers(false));
    }
  }, [isOpen, effectiveChannel, deliveryRequireDriver]);

  // Inicializar estado únicamente cuando el modal pasa de cerrado a abierto
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `pos-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      }
      setAmountTenderedStr(total.toFixed(2));
      setCurrency('NIO');
      setReference('');
      setNotes('');
      setLocalError(null);
      setApprovalToken(null);
      setCreditPrimaStr('0');
      setTipBankId('');
      setTipReference('');

      if (savedTableTip) {
        const modeUpper = String(savedTableTip.tipMode || '').toUpperCase();
        if (modeUpper === 'PERCENT') {
          const pct =
            savedTableTip.tipPercent != null && Number(savedTableTip.tipPercent) > 0
              ? Number(savedTableTip.tipPercent)
              : tipDefaultPercent;
          setTipMode('PERCENT');
          setActiveTipPercent(pct);
          setTipCurrency('NIO');
          setTipCustomAmountStr('');
          setTipMethod('EFECTIVO');
        } else if (modeUpper === 'CUSTOM' && Number(savedTableTip.tipAmount || 0) > 0) {
          setTipMode('CUSTOM');
          setActiveTipPercent(tipDefaultPercent);
          setTipCustomAmountStr(Number(savedTableTip.tipAmount).toFixed(2));
          setTipCurrency(String(savedTableTip.tipCurrency || 'NIO').toUpperCase() === 'USD' ? 'USD' : 'NIO');
          setTipMethod('EFECTIVO');
        } else {
          setTipMode('NONE');
          setActiveTipPercent(tipDefaultPercent);
          setTipCustomAmountStr('');
          setTipCurrency('NIO');
          setTipMethod('EFECTIVO');
        }
      } else {
        setTipMode('NONE');
        setActiveTipPercent(tipDefaultPercent);
        setTipMethod('EFECTIVO');
        setTipCurrency('NIO');
        setTipCustomAmountStr('');
      }

      if (initialCustomer && initialCustomer.name) {
        setSelectedCustomer({
          id: initialCustomer.id ?? null,
          name: initialCustomer.name,
          phone: initialCustomer.phone ?? null,
          ruc: initialCustomer.ruc ?? null,
          creditLimit: initialCustomer.creditLimit ?? null,
          lastAddressText: initialCustomer.lastAddressText ?? null,
          deliveryReference: initialCustomer.deliveryReference ?? null,
          creditSummary: initialCustomer.creditSummary ?? null,
        });
        if (initialCustomer.phone && !deliveryPhone) {
          setDeliveryPhone(initialCustomer.phone);
        }
        if (initialCustomer.lastAddressText && !deliveryAddress) {
          setDeliveryAddress(initialCustomer.lastAddressText);
        }
        if (initialCustomer.deliveryReference && !deliveryReference) {
          setDeliveryReference(initialCustomer.deliveryReference);
        }
        if (initialCustomer.id && (!initialCustomer.lastAddressText || !initialCustomer.deliveryReference)) {
          getCustomer(initialCustomer.id)
            .then((fullCust) => {
              if (!fullCust) return;
              setSelectedCustomer((prev) => ({
                ...prev,
                lastAddressText: prev.lastAddressText || fullCust.lastAddressText || null,
                deliveryReference: prev.deliveryReference || fullCust.deliveryReference || null,
              }));
              const storeState = usePosCartStore.getState();
              if (!storeState.deliveryAddress.trim() && fullCust.lastAddressText) {
                setDeliveryAddress(fullCust.lastAddressText);
              }
              if (!storeState.deliveryReference.trim() && fullCust.deliveryReference) {
                setDeliveryReference(fullCust.deliveryReference);
              }
            })
            .catch(() => {});
        }
      } else {
        setSelectedCustomer({
          id: null,
          name: 'Consumidor final',
          phone: null,
          ruc: null,
          creditLimit: null,
          creditSummary: null,
        });
      }

      // Si multimoneda o propina están activas, cargar tasa de cambio
      if (multiCurrencyEnabled || tipEnabled) {
        getPosExchangeRate()
          .then((rateData) => {
            if (rateData && typeof rateData.rate === 'number') {
              setExchangeRate(rateData.rate);
            }
          })
          .catch(() => {});
      }

      // Cargar bancos si se requieren
      getPosBanks()
        .then((bList) => {
          setBanks(bList || []);
          if (bList && bList.length > 0) {
            setSelectedBankId(bList[0].id);
            setTipBankId(bList[0].id);
          }
        })
        .catch(() => {});

      // Cargar vendedores / personal activo para asignación de ruta
      let restoredPin = '';
      try {
        restoredPin = sessionStorage.getItem(pinnedSellerStorageKey) || '';
      } catch {
        restoredPin = '';
      }
      setPinDirectSeller(Boolean(restoredPin));
      setDirectSellerId(restoredPin);

      getPosStaffOptions()
        .then((list) => {
          setStaffOptions(list || []);
          if (restoredPin && !list.some((u) => u.id === restoredPin)) {
            setDirectSellerId('');
            setPinDirectSeller(false);
            try {
              sessionStorage.removeItem(pinnedSellerStorageKey);
            } catch {}
          }
        })
        .catch(() => {});

      // Inicializar líneas de pago mixto
      setMixedLines([
        {
          id: 'line-1',
          method: 'EFECTIVO',
          currency: 'NIO',
          amountStr: (total / 2).toFixed(2),
          amountTenderedStr: (total / 2).toFixed(2),
          reference: '',
          bankId: '',
        },
        {
          id: 'line-2',
          method: 'TRANSFERENCIA',
          currency: 'NIO',
          amountStr: (total - total / 2).toFixed(2),
          amountTenderedStr: (total - total / 2).toFixed(2),
          reference: '',
          bankId: '',
        },
      ]);
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      idempotencyKeyRef.current = '';
    }
  }, [isOpen, total, multiCurrencyEnabled, tipEnabled, tipDefaultPercent, savedTableTip, initialCustomer, deliveryPhone, deliveryAddress, deliveryReference, setDeliveryPhone, setDeliveryAddress, setDeliveryReference, pinnedSellerStorageKey]);

  // Si cambia el total mientras el modal está abierto (ej. al editar la tarifa de envío),
  // sincronizar el monto recibido sin reiniciar el cliente ni los demás campos
  useEffect(() => {
    if (!isOpen) return;
    if (currency === 'NIO') {
      setAmountTenderedStr(total.toFixed(2));
    } else {
      const usdVal = Math.ceil((total / exchangeRate) * 100) / 100;
      setAmountTenderedStr(usdVal.toFixed(2));
    }
    setMixedLines((prev) => {
      if (prev.length !== 2) return prev;
      const half = Math.round((total / 2) * 100) / 100;
      const rest = Math.round((total - half) * 100) / 100;
      return [
        { ...prev[0], amountStr: half.toFixed(2), amountTenderedStr: half.toFixed(2) },
        { ...prev[1], amountStr: rest.toFixed(2), amountTenderedStr: rest.toFixed(2) },
      ];
    });
  }, [total, isOpen, currency, exchangeRate]);

  // Actualizar primera fecha de pago de crédito cuando cambia la frecuencia
  useEffect(() => {
    setCreditFirstDueDate(getDefaultFirstDueDate(creditFrequency));
  }, [creditFrequency]);

  // Cálculos de montos en moneda extranjera y vuelto
  const numericPrima = Math.max(0, parseFloat(creditPrimaStr) || 0);

  // Equivalente en dólares del total
  const totalInUsd = useMemo(() => {
    return Math.ceil((total / exchangeRate) * 100) / 100;
  }, [total, exchangeRate]);

  // Cálculos de propina voluntaria (siempre separada de payments[])
  const tipPercentAmountNio = useMemo(() => {
    return calculateTipFromTotal(total, activeTipPercent);
  }, [total, activeTipPercent]);

  const effectiveTipCurrency: 'NIO' | 'USD' =
    tipMode === 'CUSTOM' && tipMethod === 'EFECTIVO' ? tipCurrency : 'NIO';

  const parsedCustomTipAmount = useMemo(() => {
    const val = parseFloat(tipCustomAmountStr);
    return Number.isFinite(val) ? val : 0;
  }, [tipCustomAmountStr]);

  const tipPreviewNio = useMemo(() => {
    if (!canOfferTip || tipMode === 'NONE') return 0;
    if (tipMode === 'PERCENT') return tipPercentAmountNio;
    if (parsedCustomTipAmount <= 0) return 0;
    if (effectiveTipCurrency === 'USD') {
      return Math.round(parsedCustomTipAmount * exchangeRate * 100) / 100;
    }
    return Math.round(parsedCustomTipAmount * 100) / 100;
  }, [canOfferTip, tipMode, tipPercentAmountNio, parsedCustomTipAmount, effectiveTipCurrency, exchangeRate]);

  const isTipCustomInvalid = canOfferTip && tipMode === 'CUSTOM' && parsedCustomTipAmount <= 0;
  const totalWithTip = Math.round((total + tipPreviewNio) * 100) / 100;

  // Monto recibido
  const amountTendered = useMemo(() => {
    const val = parseFloat(amountTenderedStr) || 0;
    return val;
  }, [amountTenderedStr]);

  // Monto cubierto en córdobas por el pago simple
  const singleCoveredNio = useMemo(() => {
    if (singleMethod === 'CREDITO') {
      return total; // El crédito cubre el total (menos prima pagada)
    }
    if (currency === 'USD') {
      return Math.round(amountTendered * exchangeRate * 100) / 100;
    }
    return amountTendered;
  }, [singleMethod, currency, amountTendered, exchangeRate, total]);

  // Vuelto / Cambio en córdobas
  const singleChangeNio = useMemo(() => {
    if (singleMethod === 'CREDITO') return 0;
    const diff = singleCoveredNio - total;
    return diff > 0 ? Math.round(diff * 100) / 100 : 0;
  }, [singleCoveredNio, total, singleMethod]);

  const isSingleShort = useMemo(() => {
    if (singleMethod === 'CREDITO') return false;
    return singleCoveredNio < total - 0.009;
  }, [singleCoveredNio, total, singleMethod]);

  // Sugerencias dinámicas de montos en efectivo por encima del total (misma lógica del desktop)
  const quickBills = useMemo(() => {
    const rawTarget = currency === 'USD' ? totalInUsd : total;
    const target = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : 0;

    if (currency === 'USD') {
      const baseBills = [1, 5, 10, 20, 50, 100];
      if (target <= 0) return [5, 10, 20, 50, 100];

      const candidates = new Set<number>();
      for (const bill of baseBills) {
        if (bill > target) candidates.add(bill);
      }

      const steps =
        target < 100
          ? [5, 10, 20, 50, 100]
          : [10, 20, 50, 100, 500];

      for (const step of steps) {
        const next = Math.ceil(target / step) * step;
        if (next > target) candidates.add(next);
        else candidates.add(next + step);
      }

      if (target >= 100) {
        const next100 = Math.floor(target / 100 + 1) * 100;
        candidates.add(next100);
        candidates.add(next100 + 50);
        candidates.add(next100 + 100);
      }

      return Array.from(candidates)
        .filter((v) => v > target)
        .sort((a, b) => a - b)
        .slice(0, 5);
    }

    // NIO (Córdobas): billetes reales 10, 20, 50, 100, 200, 500, 1000
    if (target <= 0) return [50, 100, 200, 500, 1000];

    const candidates = new Set<number>();
    for (const bill of [50, 100, 200, 500, 1000]) {
      if (bill > target) candidates.add(bill);
    }

    let steps: number[];
    if (target < 100) {
      steps = [20, 50, 100, 200, 500, 1000];
    } else if (target < 500) {
      steps = [50, 100, 200, 500, 1000];
    } else if (target < 1000) {
      steps = [100, 200, 500, 1000, 2000];
    } else if (target < 5000) {
      steps = [100, 500, 1000, 5000];
    } else {
      steps = [500, 1000, 2000, 5000, 10000];
    }

    for (const step of steps) {
      const rounded = Math.ceil(target / step) * step;
      if (rounded > target) {
        candidates.add(rounded);
      } else if (step >= 500 || target < 500) {
        candidates.add(rounded + step);
      }
    }

    if (target >= 500) {
      const next500 = Math.floor(target / 500 + 1) * 500;
      const next1000 = Math.floor(target / 1000 + 1) * 1000;
      candidates.add(next500);
      candidates.add(next1000);
      if (target >= 1000) {
        candidates.add(next1000 + 500);
        candidates.add(next1000 + 1000);
      }
    }

    return Array.from(candidates)
      .filter((v) => v > target)
      .sort((a, b) => a - b)
      .slice(0, 5);
  }, [currency, total, totalInUsd]);

  // Vista previa del plan de crédito con computeCreditPlanPreview
  const creditPlanPreview: CreditPlanPreviewResult | null = useMemo(() => {
    if (singleMethod !== 'CREDITO') return null;

    if (creditMode === 'SINGLE') {
      return null;
    }

    const preview = computeCreditPlanPreview({
      mode: 'INSTALLMENTS',
      total,
      downPayment: numericPrima,
      installmentsCount: creditInstallmentsCount,
      frequency: creditFrequency,
      firstDueDate: creditFirstDueDate,
      interestEnabled: creditInterestEnabled,
      interestType: creditInterestType,
      interestRate: creditInterestRate,
    });

    return preview;
  }, [
    singleMethod,
    creditMode,
    total,
    numericPrima,
    creditInstallmentsCount,
    creditFrequency,
    creditFirstDueDate,
    creditInterestEnabled,
    creditInterestType,
    creditInterestRate,
  ]);

  // Validación de Límite de Crédito
  const creditValidation = useMemo(() => {
    if (singleMethod !== 'CREDITO') return { valid: true };

    if (!selectedCustomer.id || selectedCustomer.name === 'Consumidor final') {
      return {
        valid: false,
        error: 'Para vender al crédito debés seleccionar un cliente identificado con cuenta activa.',
        requiresCustomer: true,
      };
    }

    const available = selectedCustomer.creditSummary?.availableCredit;
    const requested = total - numericPrima;

    if (available !== null && available !== undefined && requested > available) {
      const isExceeded = true;
      return {
        valid: Boolean(approvalToken) || userRole === 'ENCARGADO' || userRole === 'SUPERADMIN',
        isExceeded,
        available,
        requested,
        error: `El crédito solicitado (${formatCurrency(requested)}) supera el disponible (${formatCurrency(available)}).`,
        needsApproval: creditLimitOverrideRequiresApproval && !approvalToken && userRole === 'CAJERO',
      };
    }

    return { valid: true, isExceeded: false };
  }, [singleMethod, selectedCustomer, total, numericPrima, approvalToken, userRole]);

  // Cálculos de Pago Mixto
  const mixedSummary = useMemo(() => {
    let totalCoveredNio = 0;
    mixedLines.forEach((line) => {
      const amt = parseFloat(line.amountStr) || 0;
      if (line.currency === 'USD') {
        totalCoveredNio += amt * exchangeRate;
      } else {
        totalCoveredNio += amt;
      }
    });

    totalCoveredNio = Math.round(totalCoveredNio * 100) / 100;
    const remainingNio = Math.max(0, Math.round((total - totalCoveredNio) * 100) / 100);
    const changeNio = Math.max(0, Math.round((totalCoveredNio - total) * 100) / 100);
    const isCovered = totalCoveredNio >= total - 0.01;

    return {
      totalCoveredNio,
      remainingNio,
      changeNio,
      isCovered,
    };
  }, [mixedLines, total, exchangeRate]);

  // Acciones en líneas de pago mixto
  const handleAddMixedLine = () => {
    const remaining = mixedSummary.remainingNio > 0 ? mixedSummary.remainingNio : 0;
    const newLine: MixedPaymentLine = {
      id: `line-${Date.now()}`,
      method: 'EFECTIVO',
      currency: 'NIO',
      amountStr: remaining > 0 ? remaining.toFixed(2) : '0.00',
      amountTenderedStr: remaining > 0 ? remaining.toFixed(2) : '0.00',
      reference: '',
      bankId: banks[0]?.id || '',
    };
    setMixedLines((prev) => [...prev, newLine]);
  };

  const handleUpdateMixedLine = (id: string, updates: Partial<MixedPaymentLine>) => {
    setMixedLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
  };

  const handleRemoveMixedLine = (id: string) => {
    if (mixedLines.length <= 1) return;
    setMixedLines((prev) => prev.filter((l) => l.id !== id));
  };

  // Envío final del cobro
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isSubmittingRef.current) return;
    setLocalError(null);

    if (isQuoteOfflineBlocked) {
      setLocalError('Esta proforma solo se puede convertir en venta con conexión a internet');
      return;
    }

    // Validaciones para canal A domicilio
    if (effectiveChannel === 'DOMICILIO') {
      const hasCustomerName =
        Boolean(selectedCustomer.id) ||
        (Boolean(selectedCustomer.name?.trim()) && selectedCustomer.name !== 'Consumidor final');
      if (!hasCustomerName) {
        setLocalError('Falta el nombre del cliente');
        return;
      }

      const resolvedDeliveryPhone = (deliveryPhone || selectedCustomer.phone || '').trim();
      if (!resolvedDeliveryPhone) {
        setLocalError('Falta el teléfono del cliente');
        return;
      }

      const resolvedDeliveryAddress = deliveryAddress.trim();
      if (!resolvedDeliveryAddress) {
        setLocalError('Falta la dirección del cliente');
        return;
      }

      if (deliveryRequireDriver && !deliveryDriverId) {
        setLocalError('Se requiere asignar un repartidor para la entrega a domicilio');
        return;
      }
    }

    const saveDeliveryToCustomerSilently = () => {
      if (effectiveChannel !== 'DOMICILIO' || !selectedCustomer.id) return;
      const addr = deliveryAddress.trim();
      const ref = deliveryReference.trim();
      const prevAddr = (selectedCustomer.lastAddressText || '').trim();
      const prevRef = (selectedCustomer.deliveryReference || '').trim();
      const addrChanged = Boolean(addr && addr !== prevAddr);
      const refChanged = ref !== prevRef;
      if (!addrChanged && !refChanged) return;
      const updateBody: { address?: string; deliveryReference?: string | null } = {};
      if (addrChanged) updateBody.address = addr;
      if (refChanged) updateBody.deliveryReference = ref || null;
      updateCustomer(selectedCustomer.id, updateBody).catch(() => {});
    };

    // Validación de turno e idempotencia
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pos-${Date.now()}`;
    }

    // Validación de propina voluntaria (nunca se mezcla con payments[])
    let tipPayload: CreateSaleTipPayload | undefined = undefined;
    if (canOfferTip && tipMode !== 'NONE') {
      const cleanBankId =
        (tipMethod === 'TARJETA' || tipMethod === 'TRANSFERENCIA') && tipBankId
          ? tipBankId
          : undefined;
      const cleanRef =
        (tipMethod === 'TARJETA' || tipMethod === 'TRANSFERENCIA') && tipReference.trim()
          ? tipReference.trim()
          : undefined;

      if (tipMode === 'PERCENT') {
        if (tipPercentAmountNio > 0) {
          tipPayload = {
            mode: 'PERCENT',
            percent: activeTipPercent,
            currency: 'NIO',
            paymentMethod: tipMethod,
            bankId: cleanBankId,
            reference: cleanRef,
          };
        }
      } else if (tipMode === 'CUSTOM') {
        if (!Number.isFinite(parsedCustomTipAmount) || parsedCustomTipAmount <= 0) {
          setLocalError('Ingresá un monto de propina mayor a cero.');
          return;
        }
        tipPayload = {
          mode: 'CUSTOM',
          amount: Math.round(parsedCustomTipAmount * 100) / 100,
          currency: effectiveTipCurrency,
          exchangeRate: effectiveTipCurrency === 'USD' ? exchangeRate : undefined,
          paymentMethod: tipMethod,
          bankId: cleanBankId,
          reference: cleanRef,
        };
      }
    }

    // 1. Validaciones Pago Mixto
    if (activeTab === 'MIXTO') {
      if (!mixedSummary.isCovered) {
        setLocalError(`Aún faltan ${formatCurrency(mixedSummary.remainingNio)} para cubrir el total de la venta.`);
        return;
      }

      // Validar referencias y bancos si políticas lo exigen
      for (const line of mixedLines) {
        if (line.method === 'TARJETA' && requireReferenceCard && !line.reference.trim()) {
          setLocalError('El número de referencia o voucher de la tarjeta es obligatorio.');
          return;
        }
        if (line.method === 'TRANSFERENCIA' && requireReferenceTransfer && !line.reference.trim()) {
          setLocalError('El número de referencia de la transferencia es obligatorio.');
          return;
        }
        if ((line.method === 'TARJETA' || line.method === 'TRANSFERENCIA') && requireBankCardTransfer && !line.bankId) {
          setLocalError('Debés seleccionar el banco emisor o receptor.');
          return;
        }
      }

      const paymentsPayload: CreateSalePaymentPayload[] = mixedLines.map((line) => {
        const amt = parseFloat(line.amountStr) || 0;
        const bankObj = banks.find((b) => b.id === line.bankId);
        return {
          method: line.method,
          currency: line.currency,
          exchangeRate: line.currency === 'USD' ? exchangeRate : undefined,
          amount: amt,
          amountTendered: parseFloat(line.amountTenderedStr) || amt,
          reference: line.reference.trim() || undefined,
          bankId: line.bankId || undefined,
          bankName: bankObj?.name,
        };
      });

      const selectedSellerObj = staffOptions.find((u) => u.id === directSellerId);
      const effectivePhone =
        effectiveChannel === 'DOMICILIO'
          ? (deliveryPhone || selectedCustomer.phone || '').trim() || undefined
          : selectedCustomer.phone || undefined;
      const submission: FinalPaymentSubmission = {
        method: 'MIXTO',
        amountPaid: mixedSummary.totalCoveredNio,
        change: mixedSummary.changeNio,
        customerName: selectedCustomer.name !== 'Consumidor final' ? selectedCustomer.name : undefined,
        customerPhone: effectivePhone,
        customerId: selectedCustomer.id || undefined,
        customerRuc: selectedCustomer.ruc || undefined,
        deliveryFee: effectiveChannel === 'DOMICILIO' ? Math.max(0, Number(deliveryFee || 0)) : undefined,
        deliveryAddress: effectiveChannel === 'DOMICILIO' ? deliveryAddress.trim() || undefined : undefined,
        deliveryPhone: effectiveChannel === 'DOMICILIO' ? effectivePhone : undefined,
        deliveryReference: effectiveChannel === 'DOMICILIO' ? deliveryReference.trim() : undefined,
        deliveryDriverId: effectiveChannel === 'DOMICILIO' ? deliveryDriverId || undefined : undefined,
        notes: notes.trim() || undefined,
        payments: paymentsPayload,
        tip: tipPayload,
        sellerId: directSellerId || undefined,
        sellerName: selectedSellerObj?.name || undefined,
        clientGeneratedId: idempotencyKeyRef.current,
      };

      try {
        isSubmittingRef.current = true;
        saveDeliveryToCustomerSilently();
        await onSubmitSale(submission);
      } catch {
        // El error ya es manejado en el componente padre
      } finally {
        isSubmittingRef.current = false;
      }
      return;
    }

    // 2. Validaciones Pago Simple
    if (singleMethod === 'EFECTIVO' && isSingleShort) {
      setLocalError(
        `El monto recibido (${formatCurrency(singleCoveredNio)}) no alcanza a cubrir el total (${formatCurrency(total)}).`,
      );
      return;
    }

    if (singleMethod === 'TARJETA') {
      if (requireReferenceCard && !reference.trim()) {
        setLocalError('El número de referencia o voucher de la tarjeta es obligatorio según las políticas del negocio.');
        return;
      }
      if (requireBankCardTransfer && !selectedBankId) {
        setLocalError('Debés seleccionar el banco procesador.');
        return;
      }
    }

    if (singleMethod === 'TRANSFERENCIA') {
      if (requireReferenceTransfer && !reference.trim()) {
        setLocalError('El número de referencia de la transferencia es obligatorio según las políticas del negocio.');
        return;
      }
      if (requireBankCardTransfer && !selectedBankId) {
        setLocalError('Debés seleccionar el banco receptor.');
        return;
      }
    }

    // 3. Validación de Crédito
    if (singleMethod === 'CREDITO') {
      if (!selectedCustomer.id || selectedCustomer.name === 'Consumidor final') {
        setLocalError('Para otorgar crédito debés seleccionar un cliente registrado.');
        return;
      }

      if (creditValidation.isExceeded && !creditValidation.valid) {
        setLocalError('El monto solicitado supera el límite de crédito disponible. Requiere autorización de encargado.');
        return;
      }
    }

    const selectedBankObj = banks.find((b) => b.id === selectedBankId);

    let creditPlanPayload: CreditPlanPayload | undefined = undefined;
    let finalDueDateStr: string | undefined = undefined;

    if (singleMethod === 'CREDITO') {
      if (creditMode === 'SINGLE') {
        finalDueDateStr = singleDueDate;
      } else if (creditPlanPreview) {
        finalDueDateStr = creditPlanPreview.finalDueDate;
        creditPlanPayload = {
          installmentsCount: creditInstallmentsCount,
          frequency: creditFrequency,
          firstDueDate: creditFirstDueDate,
          interestRate: creditInterestEnabled ? creditInterestRate : 0,
          interestAmount: creditPlanPreview.interestAmount,
          prima: numericPrima,
          approvalToken: approvalToken || undefined,
        };
      }
    }

    const paymentLine: CreateSalePaymentPayload = {
      method: singleMethod,
      currency,
      exchangeRate: currency === 'USD' ? exchangeRate : undefined,
      amount: currency === 'USD' ? totalInUsd : total,
      amountTendered: singleMethod === 'EFECTIVO' ? amountTendered : total,
      reference: reference.trim() || undefined,
      bankId: selectedBankId || undefined,
      bankName: selectedBankObj?.name,
    };

    const selectedSingleSellerObj = staffOptions.find((u) => u.id === directSellerId);
    const effectivePhone =
      effectiveChannel === 'DOMICILIO'
        ? (deliveryPhone || selectedCustomer.phone || '').trim() || undefined
        : selectedCustomer.phone || undefined;
    const submission: FinalPaymentSubmission = {
      method: singleMethod,
      amountPaid: singleMethod === 'EFECTIVO' ? singleCoveredNio : total,
      amountTendered: singleMethod === 'EFECTIVO' ? amountTendered : total,
      change: singleChangeNio,
      reference: reference.trim() || undefined,
      bankId: selectedBankId || undefined,
      bankName: selectedBankObj?.name,
      currency,
      exchangeRate: currency === 'USD' ? exchangeRate : undefined,
      customerId: selectedCustomer.id || undefined,
      customerName: selectedCustomer.name !== 'Consumidor final' ? selectedCustomer.name : undefined,
      customerPhone: effectivePhone,
      customerRuc: selectedCustomer.ruc || undefined,
      deliveryFee: effectiveChannel === 'DOMICILIO' ? Math.max(0, Number(deliveryFee || 0)) : undefined,
      deliveryAddress: effectiveChannel === 'DOMICILIO' ? deliveryAddress.trim() || undefined : undefined,
      deliveryPhone: effectiveChannel === 'DOMICILIO' ? effectivePhone : undefined,
      deliveryReference: effectiveChannel === 'DOMICILIO' ? deliveryReference.trim() : undefined,
      deliveryDriverId: effectiveChannel === 'DOMICILIO' ? deliveryDriverId || undefined : undefined,
      notes: notes.trim() || undefined,
      creditDueDate: finalDueDateStr,
      creditPlan: creditPlanPayload,
      approvalToken: approvalToken || undefined,
      payments: [paymentLine],
      tip: tipPayload,
      sellerId: directSellerId || undefined,
      sellerName: selectedSingleSellerObj?.name || undefined,
      clientGeneratedId: idempotencyKeyRef.current,
    };

    try {
      isSubmittingRef.current = true;
      saveDeliveryToCustomerSilently();
      await onSubmitSale(submission);
    } catch {
      // Manejado arriba
    } finally {
      isSubmittingRef.current = false;
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs select-none p-0 sm:p-4">
      <div className="bg-nx-surface rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[94vh] flex flex-col shadow-2xl border border-nx-border-strong overflow-hidden animate-in slide-in-from-bottom duration-200">
        {/* Encabezado */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-nx-border flex items-center justify-between shrink-0 bg-nx-surface">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink flex items-center justify-center font-black text-xs">
              POS
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-nx-ink leading-tight">
                {isTableMode
                  ? targetSubAccount
                    ? `Cobrar ${targetSubAccount.label}`
                    : 'Cobrar mesa'
                  : 'Cobrar venta'}
              </h3>
              <p className="text-xs text-nx-ink-2">
                {isTableMode && tableContext
                  ? `${/^mesa\s+/i.test(tableContext.tableNumber) ? tableContext.tableNumber : `Mesa ${tableContext.tableNumber}`}${tableContext.zoneName ? ` · ${tableContext.zoneName}` : ''}`
                  : sourceQuoteNumber
                    ? `Comprobante y forma de pago · Proforma ${sourceQuoteNumber}`
                    : 'Comprobante y forma de pago'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-nx-ink-3 hover:text-nx-ink hover:bg-nx-surface-2 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Formulario scrolleable */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Display de Total */}
          <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 rounded-2xl p-4 text-center">
            <span className="text-xs font-bold text-emerald-800 dark:text-emerald-200 uppercase tracking-wider block mb-0.5">
              {calcSummary && calcSummary.taxAmount > 0
                ? 'Total de la venta (con IVA)'
                : 'Total de la venta'}
            </span>
            <div className="text-3xl sm:text-4xl font-black text-emerald-950 dark:text-emerald-200 tracking-tight tabular-nums whitespace-nowrap">
              {formatCurrency(total)}
            </div>
            {calcSummary && (calcSummary.lineDiscountTotal > 0 || calcSummary.discountAmount > 0 || (calcSummary.promoDiscountTotal ?? 0) > 0) && (
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                {(calcSummary.promoDiscountTotal ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60">
                    Ahorro en promociones: -{formatCurrency(calcSummary.promoDiscountTotal)}
                  </span>
                )}
                {calcSummary.lineDiscountTotal > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60">
                    Desc. por producto: -{formatCurrency(calcSummary.lineDiscountTotal)}
                  </span>
                )}
                {calcSummary.discountAmount > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60">
                    Desc. general: -{formatCurrency(calcSummary.discountAmount)}
                  </span>
                )}
              </div>
            )}
            {effectiveChannel === 'DOMICILIO' && (
              <div className="mt-1 text-xs font-semibold text-blue-900 dark:text-blue-200 bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1.5 tabular-nums">
                <span>A domicilio · Envío: {formatCurrency(deliveryFee)}</span>
              </div>
            )}
            {tipPreviewNio > 0 && (
              <div className="mt-1.5 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-2.5 py-1 rounded-lg inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 tabular-nums">
                <span>+ Propina: {formatCurrency(tipPreviewNio)}</span>
                <span className="text-amber-500">•</span>
                <span className="text-emerald-950 dark:text-emerald-200 font-black">
                  Total a cobrar: {formatCurrency(totalWithTip)}
                </span>
              </div>
            )}
            {multiCurrencyEnabled && (
              <div className="text-xs text-emerald-900/80 dark:text-emerald-200 font-bold mt-1.5 inline-flex items-center gap-1.5 bg-emerald-100/60 dark:bg-emerald-950/60 px-2.5 py-0.5 rounded-lg border border-emerald-200/60 dark:border-emerald-800/60">
                <span>Equivalente venta: US$ {totalInUsd.toFixed(2)}</span>
                <span className="text-nx-ink-3">•</span>
                <span className="text-xs font-medium text-emerald-800 dark:text-emerald-200">
                  Tasa: C$ {exchangeRate.toFixed(2)}
                </span>
              </div>
            )}
          </div>

          {/* Aviso cuando las promociones no pudieron aplicarse (fallback) */}
          {fallbackNotice && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <WarningCircle size={17} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" weight="fill" />
              <span className="font-semibold leading-relaxed">{fallbackNotice}</span>
            </div>
          )}

          {/* Errores del API o de validación local */}
          {(isQuoteOfflineBlocked || localError || errorMessage) && (
            <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <WarningCircle size={17} className="shrink-0 mt-0.5" weight="fill" />
              <div className="flex-1">
                <span>
                  {isQuoteOfflineBlocked
                    ? 'Esta proforma solo se puede convertir en venta con conexión a internet'
                    : localError || errorMessage}
                </span>
                {errorMessage && (errorMessage.includes('precio') || errorMessage.includes('stock') || errorMessage.includes('PRICE_MISMATCH')) && onReloadProducts && (
                  <button
                    type="button"
                    onClick={onReloadProducts}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-100 dark:bg-red-950/60 hover:bg-red-200 dark:hover:bg-red-950/60 text-red-800 dark:text-red-200 rounded-lg font-bold text-xs cursor-pointer min-h-[44px]"
                  >
                    <ArrowsClockwise size={15} />
                    <span>Recargar catálogo y actualizar</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 1. Selector de Cliente */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-nx-ink-2">
                Cliente de la venta {effectiveChannel === 'DOMICILIO' && <span className="text-red-500">*</span>}
              </label>
              {effectiveChannel === 'DOMICILIO' && (!selectedCustomer.id && selectedCustomer.name === 'Consumidor final') && (
                <span className="text-xs font-bold text-red-600 dark:text-red-300">Obligatorio para envío</span>
              )}
            </div>
            <CustomerSelector
              selectedCustomer={selectedCustomer}
              onChangeCustomer={(c) => {
                setSelectedCustomer(c);
                setApprovalToken(null);
                setLocalError(null);
                if (c.id || (c.name && c.name !== 'Consumidor final')) {
                  setDeliveryPhone(c.phone || '');
                  setDeliveryAddress(c.lastAddressText || '');
                  setDeliveryReference(c.deliveryReference || '');
                  if (c.id && (!c.lastAddressText || !c.deliveryReference)) {
                    getCustomer(c.id)
                      .then((fullCust) => {
                        if (!fullCust) return;
                        setSelectedCustomer((prev) =>
                          prev.id === c.id
                            ? {
                                ...prev,
                                lastAddressText: prev.lastAddressText || fullCust.lastAddressText || null,
                                deliveryReference: prev.deliveryReference || fullCust.deliveryReference || null,
                              }
                            : prev,
                        );
                        if (!c.lastAddressText && fullCust.lastAddressText) {
                          setDeliveryAddress(fullCust.lastAddressText);
                        }
                        if (!c.deliveryReference && fullCust.deliveryReference) {
                          setDeliveryReference(fullCust.deliveryReference);
                        }
                      })
                      .catch(() => {});
                  }
                } else {
                  setDeliveryPhone('');
                  setDeliveryAddress('');
                  setDeliveryReference('');
                }
              }}
              carteraActive={carteraActive}
              userRole={userRole}
              posVertical={posVertical}
              deliveryChannelEnabled={isTableMode ? false : deliveryChannelEnabled}
            />
          </div>

          {/* 1b. Datos de entrega a domicilio */}
          {effectiveChannel === 'DOMICILIO' && (
            <DeliveryCheckoutFields
              deliveryPhone={deliveryPhone}
              onChangeDeliveryPhone={(val) => {
                setDeliveryPhone(val);
                setLocalError(null);
              }}
              deliveryFee={deliveryFee}
              onChangeDeliveryFee={setDeliveryFee}
              deliveryAddress={deliveryAddress}
              onChangeDeliveryAddress={(val) => {
                setDeliveryAddress(val);
                setLocalError(null);
              }}
              deliveryReference={deliveryReference}
              onChangeDeliveryReference={setDeliveryReference}
              requireDriver={Boolean(deliveryRequireDriver)}
              deliveryDriverId={deliveryDriverId}
              onChangeDeliveryDriverId={(val) => {
                setDeliveryDriverId(val);
                setLocalError(null);
              }}
              drivers={drivers}
              isLoadingDrivers={isLoadingDrivers}
            />
          )}

          {/* 2. Modalidad: Simple vs Mixto */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-nx-surface-2 p-1 border border-nx-border-strong text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('SIMPLE')}
              className={`px-3 py-2 rounded-lg transition-all min-h-[44px] flex items-center justify-center text-center leading-tight whitespace-normal cursor-pointer ${
                activeTab === 'SIMPLE' ? 'bg-nx-surface text-nx-ink shadow-xs' : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Pago único
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('MIXTO')}
              className={`px-3 py-2 rounded-lg transition-all min-h-[44px] flex items-center justify-center text-center leading-tight whitespace-normal cursor-pointer ${
                activeTab === 'MIXTO' ? 'bg-nx-surface text-nx-ink shadow-xs' : 'text-nx-ink-2 hover:text-nx-ink'
              }`}
            >
              Pago mixto (combinar)
            </button>
          </div>

          {/* VISTA 1: PAGO ÚNICO */}
          {activeTab === 'SIMPLE' && (
            <div className="space-y-3.5">
              {/* Selector de Métodos de Pago */}
              <div>
                <label className="block text-xs font-bold text-nx-ink-2 mb-1.5">
                  Método de pago
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {enabledPaymentMethods.includes('EFECTIVO') && (
                    <button
                      type="button"
                      onClick={() => setSingleMethod('EFECTIVO')}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 min-h-[52px] cursor-pointer transition-all ${
                        singleMethod === 'EFECTIVO'
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink shadow-sm'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                      }`}
                    >
                      <Money size={18} weight={singleMethod === 'EFECTIVO' ? 'fill' : 'regular'} />
                      <span>Efectivo</span>
                    </button>
                  )}

                  {enabledPaymentMethods.includes('TARJETA') && (
                    <button
                      type="button"
                      onClick={() => setSingleMethod('TARJETA')}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 min-h-[52px] cursor-pointer transition-all ${
                        singleMethod === 'TARJETA'
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink shadow-sm'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                      }`}
                    >
                      <CreditCard size={18} weight={singleMethod === 'TARJETA' ? 'fill' : 'regular'} />
                      <span>Tarjeta</span>
                    </button>
                  )}

                  {enabledPaymentMethods.includes('TRANSFERENCIA') && (
                    <button
                      type="button"
                      onClick={() => setSingleMethod('TRANSFERENCIA')}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 min-h-[52px] cursor-pointer transition-all ${
                        singleMethod === 'TRANSFERENCIA'
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink shadow-sm'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                      }`}
                    >
                      <ArrowsLeftRight size={18} weight={singleMethod === 'TRANSFERENCIA' ? 'bold' : 'regular'} />
                      <span>Transferencia</span>
                    </button>
                  )}

                  {enabledPaymentMethods.includes('CREDITO') && carteraActive && (
                    <button
                      type="button"
                      onClick={() => setSingleMethod('CREDITO')}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 min-h-[52px] cursor-pointer transition-all ${
                        singleMethod === 'CREDITO'
                          ? 'bg-emerald-900 text-white border-emerald-900 shadow-sm'
                          : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                      }`}
                    >
                      <Receipt size={18} weight={singleMethod === 'CREDITO' ? 'fill' : 'regular'} />
                      <span>Crédito</span>
                    </button>
                  )}
                </div>
              </div>

              {/* OPCIONES DE EFECTIVO */}
              {singleMethod === 'EFECTIVO' && (
                <div className="space-y-3 bg-nx-surface-2/80 p-3.5 rounded-2xl border border-nx-border-strong">
                  {/* Selector Córdobas / Dólares */}
                  {multiCurrencyEnabled && (
                    <div className="flex items-center justify-between pb-2 border-b border-nx-border">
                      <span className="text-xs font-semibold text-nx-ink-2">Moneda del cobro</span>
                      <div className="flex rounded-lg bg-nx-border-strong p-0.5 text-xs font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setCurrency('NIO');
                            setAmountTenderedStr(total.toFixed(2));
                          }}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer min-h-[36px] ${
                            currency === 'NIO' ? 'bg-nx-surface text-nx-ink shadow-2xs' : 'text-nx-ink-2'
                          }`}
                        >
                          C$ Córdobas
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCurrency('USD');
                            setAmountTenderedStr(totalInUsd.toFixed(2));
                          }}
                          className={`px-3 py-1 rounded-md transition-colors cursor-pointer min-h-[36px] ${
                            currency === 'USD' ? 'bg-nx-surface text-nx-ink shadow-2xs' : 'text-nx-ink-2'
                          }`}
                        >
                          US$ Dólares
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Input de monto recibido */}
                  <div>
                    <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                      Monto recibido {currency === 'USD' ? '(US$)' : '(C$)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-nx-ink-3">
                        {currency === 'USD' ? 'US$' : 'C$'}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={amountTenderedStr}
                        onChange={(e) => setAmountTenderedStr(e.target.value)}
                        className="w-full pl-11 pr-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-base font-black text-nx-ink focus:outline-hidden focus:border-nx-ink min-h-[44px]"
                      />
                    </div>
                  </div>

                  {/* Sugerencias dinámicas de billetes rápidos */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setAmountTenderedStr(currency === 'USD' ? totalInUsd.toFixed(2) : total.toFixed(2))
                      }
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border min-h-[40px] cursor-pointer transition-colors ${
                        Math.abs(amountTendered - (currency === 'USD' ? totalInUsd : total)) < 0.005
                          ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-transparent'
                          : 'bg-nx-surface hover:bg-nx-surface-2 text-nx-ink border-nx-border-strong'
                      }`}
                    >
                      Exacto ({currency === 'USD' ? `US$ ${totalInUsd.toFixed(2)}` : formatCurrency(total)})
                    </button>
                    {quickBills.map((b) => {
                      const isSelectedQuick = Math.abs(amountTendered - b) < 0.005;
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setAmountTenderedStr(b.toFixed(2))}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg border min-h-[40px] cursor-pointer tabular-nums transition-colors ${
                            isSelectedQuick
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                              : 'bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/60'
                          }`}
                        >
                          {currency === 'USD'
                            ? `US$ ${b.toLocaleString('en-US')}`
                            : `C$ ${b.toLocaleString('en-US')}`}
                        </button>
                      );
                    })}
                  </div>

                  {/* Cuadro de vuelto en Córdobas */}
                  <div
                    className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                      isSingleShort
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200 font-bold'
                    }`}
                  >
                    <div>
                      <span className="block font-semibold">
                        {isSingleShort ? 'Faltan para completar el total' : 'Cambio / Vuelto a entregar'}
                      </span>
                      {currency === 'USD' && !isSingleShort && (
                        <span className="text-xs text-emerald-800/80 dark:text-emerald-200 font-normal">
                          El vuelto siempre se entrega en Córdobas (C$)
                        </span>
                      )}
                    </div>
                    <span className="text-base font-black">
                      {isSingleShort
                        ? formatCurrency(total - singleCoveredNio)
                        : formatCurrency(singleChangeNio)}
                    </span>
                  </div>
                </div>
              )}

              {/* OPCIONES DE TARJETA */}
              {singleMethod === 'TARJETA' && (
                <div className="bg-nx-surface-2/80 p-3.5 rounded-2xl border border-nx-border-strong space-y-3">
                  {requireBankCardTransfer && banks.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Banco procesador *
                      </label>
                      <select
                        value={selectedBankId}
                        onChange={(e) => setSelectedBankId(e.target.value)}
                        className="w-full px-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                      >
                        {banks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.code || 'POS'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                      Número de autorización / voucher {requireReferenceCard && '*'}
                    </label>
                    <input
                      type="text"
                      required={requireReferenceCard}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Ej: 123456"
                      className="w-full px-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px] focus:outline-hidden focus:border-nx-ink"
                    />
                  </div>
                </div>
              )}

              {/* OPCIONES DE TRANSFERENCIA */}
              {singleMethod === 'TRANSFERENCIA' && (
                <div className="bg-nx-surface-2/80 p-3.5 rounded-2xl border border-nx-border-strong space-y-3">
                  {requireBankCardTransfer && banks.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Banco receptor *
                      </label>
                      <select
                        value={selectedBankId}
                        onChange={(e) => setSelectedBankId(e.target.value)}
                        className="w-full px-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                      >
                        {banks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.code || 'Cuenta'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                      Número de referencia o confirmación {requireReferenceTransfer && '*'}
                    </label>
                    <input
                      type="text"
                      required={requireReferenceTransfer}
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Ej: BAC-987654 / Banpro"
                      className="w-full px-3 py-2.5 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px] focus:outline-hidden focus:border-nx-ink"
                    />
                  </div>
                </div>
              )}

              {/* OPCIONES DE CRÉDITO */}
              {singleMethod === 'CREDITO' && (
                <div className="bg-emerald-50/50 dark:bg-emerald-950/40 p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 space-y-3">
                  {/* Validación de cliente identificado */}
                  {(!selectedCustomer.id || selectedCustomer.name === 'Consumidor final') && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <WarningCircle size={16} className="shrink-0 mt-0.5" weight="fill" />
                      <span>
                        Debés buscar o registrar un cliente identificado para otorgar una venta al crédito.
                      </span>
                    </div>
                  )}

                  {/* Alerta de Límite Superado */}
                  {creditValidation.isExceeded && (
                    <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 rounded-xl text-xs text-red-800 dark:text-red-200 space-y-2">
                      <div className="flex items-start gap-2">
                        <WarningCircle size={16} className="shrink-0 mt-0.5" weight="fill" />
                        <div>
                          <p className="font-bold">Límite de crédito superado</p>
                          <p className="mt-0.5">{creditValidation.error}</p>
                        </div>
                      </div>

                      {creditValidation.needsApproval && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setIsApprovalModalOpen(true)}
                            className="px-3 py-1.5 bg-nx-btn-primary-bg hover:opacity-90 text-nx-btn-primary-ink rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                          >
                            <ShieldCheck size={16} weight="bold" />
                            <span>Solicitar PIN o aprobación de encargado</span>
                          </button>
                        </div>
                      )}

                      {approvalToken && (
                        <div className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-200 font-bold bg-emerald-100/80 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                          <CheckCircle size={14} weight="fill" />
                          <span>Autorización concedida por encargado</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Selector modalidad de crédito: Un solo pago vs En cuotas */}
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-nx-surface p-1 border border-emerald-200 dark:border-emerald-800/60 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setCreditMode('SINGLE')}
                      className={`px-3 py-2 rounded-lg transition-colors cursor-pointer min-h-[44px] flex items-center justify-center text-center leading-tight whitespace-normal ${
                        creditMode === 'SINGLE'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-nx-ink-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                      }`}
                    >
                      Un solo pago
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreditMode('INSTALLMENTS')}
                      className={`px-3 py-2 rounded-lg transition-colors cursor-pointer min-h-[44px] flex items-center justify-center text-center leading-tight whitespace-normal ${
                        creditMode === 'INSTALLMENTS'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-nx-ink-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/60'
                      }`}
                    >
                      En cuotas (plan de pagos)
                    </button>
                  </div>

                  {creditMode === 'SINGLE' ? (
                    <div>
                      <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                        Fecha límite de vencimiento
                      </label>
                      <input
                        type="date"
                        value={singleDueDate}
                        onChange={(e) => setSingleDueDate(e.target.value)}
                        className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3 bg-nx-surface p-3 rounded-xl border border-emerald-100 dark:border-emerald-800/60">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                            Prima / Abono inicial (C$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={total}
                            value={creditPrimaStr}
                            onChange={(e) => setCreditPrimaStr(e.target.value)}
                            className="w-full px-3 py-2 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                            Número de cuotas
                          </label>
                          <select
                            value={creditInstallmentsCount}
                            onChange={(e) => setCreditInstallmentsCount(parseInt(e.target.value, 10))}
                            className="w-full px-3 py-2 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                          >
                            {[2, 3, 4, 5, 6, 8, 10, 12]
                              .filter((n) => n <= creditMaxInstallments)
                              .map((n) => (
                                <option key={n} value={n}>
                                  {n} cuotas
                                </option>
                              ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                            Frecuencia de pago
                          </label>
                          <select
                            value={creditFrequency}
                            onChange={(e) =>
                              setCreditFrequency(e.target.value as 'SEMANAL' | 'QUINCENAL' | 'MENSUAL')
                            }
                            className="w-full px-3 py-2 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                          >
                            {creditAllowedFrequencies.includes('SEMANAL') && (
                              <option value="SEMANAL">Semanal (cada 7 días)</option>
                            )}
                            {creditAllowedFrequencies.includes('QUINCENAL') && (
                              <option value="QUINCENAL">Quincenal (cada 15 días)</option>
                            )}
                            {creditAllowedFrequencies.includes('MENSUAL') && (
                              <option value="MENSUAL">Mensual (cada 30 días)</option>
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                            Primera fecha de vencimiento
                          </label>
                          <input
                            type="date"
                            value={creditFirstDueDate}
                            onChange={(e) => setCreditFirstDueDate(e.target.value)}
                            className="w-full px-3 py-2 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                          />
                        </div>
                      </div>

                      {/* Vista previa de cuotas */}
                      {creditPlanPreview && (
                        <div className="pt-2 border-t border-nx-border space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-nx-ink-2">Monto por cuota:</span>
                            <span className="font-black text-emerald-800 dark:text-emerald-200 text-sm whitespace-nowrap tabular-nums shrink-0">
                              {formatCurrency(creditPlanPreview.cuotas[0]?.amount || 0)}
                            </span>
                          </div>

                          <div className="max-h-36 overflow-y-auto rounded-lg border border-nx-border-strong divide-y divide-nx-border text-xs">
                            {creditPlanPreview.cuotas.map((c) => (
                              <div
                                key={c.installmentNumber}
                                className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-nx-surface hover:bg-nx-surface-2"
                              >
                                <span className="font-medium text-nx-ink-2 min-w-0">
                                  Cuota {c.installmentNumber} ({formatCalendarDate(c.dueDate)})
                                </span>
                                <span className="font-bold text-nx-ink whitespace-nowrap tabular-nums shrink-0">
                                  {formatCurrency(c.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* VISTA 2: PAGO MIXTO */}
          {activeTab === 'MIXTO' && (
            <div className="space-y-3 bg-nx-surface-2/80 p-3.5 rounded-2xl border border-nx-border-strong">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-nx-ink">Líneas de pago</span>
                <button
                  type="button"
                  onClick={handleAddMixedLine}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[40px]"
                >
                  <Plus size={14} weight="bold" />
                  <span>Agregar método</span>
                </button>
              </div>

              {/* Lista de Líneas */}
              <div className="space-y-2.5">
                {mixedLines.map((line, idx) => (
                  <div
                    key={line.id}
                    className="p-3 bg-nx-surface rounded-xl border border-nx-border-strong space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-nx-ink-2 uppercase">
                        Línea {idx + 1}
                      </span>
                      {mixedLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMixedLine(line.id)}
                          className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-lg min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
                        >
                          <Trash size={16} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-nx-ink-2 mb-0.5">
                          Método
                        </label>
                        <select
                          value={line.method}
                          onChange={(e) =>
                            handleUpdateMixedLine(line.id, {
                              method: e.target.value as 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA',
                            })
                          }
                          className="w-full px-2 py-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-lg text-xs min-h-[40px]"
                        >
                          <option value="EFECTIVO">Efectivo</option>
                          <option value="TARJETA">Tarjeta</option>
                          <option value="TRANSFERENCIA">Transferencia</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-nx-ink-2 mb-0.5">
                          Moneda
                        </label>
                        <select
                          value={line.currency}
                          onChange={(e) =>
                            handleUpdateMixedLine(line.id, {
                              currency: e.target.value as 'NIO' | 'USD',
                            })
                          }
                          className="w-full px-2 py-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-lg text-xs min-h-[40px]"
                        >
                          <option value="NIO">Córdobas (C$)</option>
                          {multiCurrencyEnabled && <option value="USD">Dólares (US$)</option>}
                        </select>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-xs font-medium text-nx-ink-2 mb-0.5">
                          Monto {line.currency === 'USD' ? '(US$)' : '(C$)'}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.amountStr}
                          onChange={(e) =>
                            handleUpdateMixedLine(line.id, {
                              amountStr: e.target.value,
                              amountTenderedStr: e.target.value,
                            })
                          }
                          className="w-full px-2 py-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-lg text-xs font-bold text-nx-ink min-h-[40px]"
                        />
                      </div>
                    </div>

                    {(line.method === 'TARJETA' || line.method === 'TRANSFERENCIA') && (
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-nx-border">
                        {requireBankCardTransfer && banks.length > 0 && (
                          <div>
                            <label className="block text-xs font-medium text-nx-ink-2 mb-0.5">
                              Banco
                            </label>
                            <select
                              value={line.bankId}
                              onChange={(e) => handleUpdateMixedLine(line.id, { bankId: e.target.value })}
                              className="w-full px-2 py-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-lg text-xs min-h-[40px]"
                            >
                              {banks.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-medium text-nx-ink-2 mb-0.5">
                            Referencia / Voucher
                          </label>
                          <input
                            type="text"
                            value={line.reference}
                            onChange={(e) => handleUpdateMixedLine(line.id, { reference: e.target.value })}
                            placeholder="Ej: Ref-001"
                            className="w-full px-2 py-1.5 bg-nx-surface-2 border border-nx-border-strong rounded-lg text-xs min-h-[40px]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Resumen de cubierto vs pendiente */}
              <div className="p-3 bg-nx-surface rounded-xl border border-nx-border-strong space-y-1.5 text-xs">
                <div className="flex justify-between text-nx-ink-2">
                  <span>Total venta:</span>
                  <span className="font-bold text-nx-ink">{formatCurrency(total)}</span>
                </div>
                <div className="flex justify-between text-nx-ink-2">
                  <span>Cubierto con líneas:</span>
                  <span className="font-bold text-emerald-800 dark:text-emerald-200">
                    {formatCurrency(mixedSummary.totalCoveredNio)}
                  </span>
                </div>
                {mixedSummary.remainingNio > 0 ? (
                  <div className="flex justify-between text-amber-700 dark:text-amber-300 font-bold pt-1 border-t border-nx-border">
                    <span>Pendiente por cubrir:</span>
                    <span>{formatCurrency(mixedSummary.remainingNio)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between text-emerald-800 dark:text-emerald-200 font-black pt-1 border-t border-nx-border">
                    <span>Cambio / Vuelto:</span>
                    <span>{formatCurrency(mixedSummary.changeNio)}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Sección Propina voluntaria (aparte del total de la venta) */}
          {canOfferTip && (
            <div className="p-3.5 bg-amber-50/50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-nx-ink">
                  Propina (voluntaria)
                </label>
                {tipPreviewNio > 0 && (
                  <span className="text-xs font-extrabold text-amber-800 dark:text-amber-200 tabular-nums whitespace-nowrap">
                    + {formatCurrency(tipPreviewNio)}
                    {effectiveTipCurrency === 'USD' && parsedCustomTipAmount > 0
                      ? ` (US$ ${parsedCustomTipAmount.toFixed(2)})`
                      : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTipMode('NONE')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    tipMode === 'NONE'
                      ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink shadow-xs'
                      : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                  }`}
                >
                  Sin propina
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTipMode('PERCENT');
                    setTipCurrency('NIO');
                  }}
                  className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${
                    tipMode === 'PERCENT'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  <span>{activeTipPercent} %</span>
                  <span
                    className={`text-xs font-medium tabular-nums whitespace-nowrap ${
                      tipMode === 'PERCENT' ? 'text-amber-100' : 'text-nx-ink-2'
                    }`}
                  >
                    {formatCurrency(tipPercentAmountNio)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTipMode('CUSTOM')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    tipMode === 'CUSTOM'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-nx-surface text-nx-ink border-nx-border-strong hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  Otro monto
                </button>
              </div>

              {tipMode !== 'NONE' && (
                <div className="space-y-2.5 pt-1 border-t border-amber-200/70 dark:border-amber-800/60">
                  {tipMode === 'CUSTOM' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[140px]">
                        <label
                          htmlFor="tip-custom-amount"
                          className="block text-xs font-semibold text-nx-ink-2 mb-1"
                        >
                          Monto de propina ({effectiveTipCurrency === 'USD' ? 'US$' : 'C$'})
                        </label>
                        <input
                          id="tip-custom-amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={tipCustomAmountStr}
                          onChange={(e) => setTipCustomAmountStr(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-sm font-bold text-nx-ink tabular-nums focus:outline-hidden focus:border-amber-600 min-h-[44px]"
                        />
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-nx-ink-2 mb-1">
                          Moneda
                        </span>
                        <div className="inline-flex rounded-xl border border-nx-border-strong bg-nx-surface overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setTipCurrency('NIO')}
                            className={`min-h-[44px] px-3 text-xs font-bold cursor-pointer ${
                              effectiveTipCurrency === 'NIO'
                                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                                : 'text-nx-ink-2 hover:bg-nx-surface-2'
                            }`}
                          >
                            C$
                          </button>
                          <button
                            type="button"
                            disabled={tipMethod !== 'EFECTIVO'}
                            onClick={() => setTipCurrency('USD')}
                            title={
                              tipMethod !== 'EFECTIVO'
                                ? 'La propina en US$ solo se acepta en efectivo'
                                : 'Propina en dólares'
                            }
                            className={`min-h-[44px] px-3 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              effectiveTipCurrency === 'USD'
                                ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink'
                                : 'text-nx-ink-2 hover:bg-nx-surface-2'
                            }`}
                          >
                            US$
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {effectiveTipCurrency === 'USD' && parsedCustomTipAmount > 0 && (
                    <p className="text-xs text-nx-ink-2 tabular-nums">
                      Equivale a {formatCurrency(tipPreviewNio)} (tasa C$ {exchangeRate.toFixed(2)})
                    </p>
                  )}

                  <div>
                    <span className="block text-xs font-semibold text-nx-ink-2 mb-1">
                      Método de pago de la propina
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'EFECTIVO', label: 'Efectivo' },
                          { id: 'TARJETA', label: 'Tarjeta' },
                          { id: 'TRANSFERENCIA', label: 'Transferencia' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setTipMethod(m.id);
                            if (m.id !== 'EFECTIVO') {
                              setTipCurrency('NIO');
                            }
                          }}
                          className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            tipMethod === m.id
                              ? 'bg-nx-btn-primary-bg text-nx-btn-primary-ink border-nx-ink'
                              : 'bg-nx-surface text-nx-ink-2 border-nx-border-strong hover:bg-nx-surface-2'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(tipMethod === 'TARJETA' || tipMethod === 'TRANSFERENCIA') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {banks.length > 0 && (
                        <div>
                          <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                            Banco (opcional)
                          </label>
                          <select
                            value={tipBankId}
                            onChange={(e) => setTipBankId(e.target.value)}
                            className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs font-medium text-nx-ink min-h-[44px]"
                          >
                            <option value="">Sin especificar</option>
                            {banks.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
                          Referencia (opcional)
                        </label>
                        <input
                          type="text"
                          value={tipReference}
                          onChange={(e) => setTipReference(e.target.value)}
                          placeholder="Número de voucher o ref."
                          className="w-full px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs text-nx-ink min-h-[44px]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Vendedor / Ruta (opcional) */}
          {!isTableMode && staffOptions.length > 0 && (
            <div className="p-3 bg-nx-surface-2 border border-nx-border-strong rounded-2xl flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-nx-ink-2 font-bold shrink-0">
                <User size={16} className="text-nx-ink-2" />
                <span>Vendedor / Ruta (opcional)</span>
              </div>
              <div className="flex items-center gap-2 flex-1 justify-end min-w-[210px]">
                <select
                  value={directSellerId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setDirectSellerId(nextId);
                    try {
                      if (!nextId) {
                        setPinDirectSeller(false);
                        sessionStorage.removeItem(pinnedSellerStorageKey);
                      } else if (pinDirectSeller) {
                        sessionStorage.setItem(pinnedSellerStorageKey, nextId);
                      }
                    } catch {}
                  }}
                  className="px-3 py-2 bg-nx-surface border border-nx-border-strong rounded-xl text-xs font-semibold text-nx-ink focus:outline-hidden focus:border-nx-ink min-h-[40px] max-w-[220px]"
                >
                  <option value="">Sin asignar (cajero actual)</option>
                  {staffOptions.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!directSellerId && !pinDirectSeller}
                  onClick={() => {
                    const nextPin = !pinDirectSeller;
                    if (nextPin && !directSellerId) return;
                    setPinDirectSeller(nextPin);
                    try {
                      if (nextPin && directSellerId) {
                        sessionStorage.setItem(pinnedSellerStorageKey, directSellerId);
                      } else {
                        sessionStorage.removeItem(pinnedSellerStorageKey);
                      }
                    } catch {}
                  }}
                  title="Mantiene seleccionado este vendedor para los siguientes cobros de la ruta"
                  className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap min-h-[40px] ${
                    pinDirectSeller && directSellerId
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs'
                      : 'bg-nx-surface border-nx-border-strong text-nx-ink-2 hover:bg-nx-surface-2'
                  }`}
                >
                  <PushPin size={14} weight={pinDirectSeller && directSellerId ? 'fill' : 'regular'} />
                  <span>{pinDirectSeller && directSellerId ? 'Fijado' : 'Fijar'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Notas de la Venta */}
          <div>
            <label className="block text-xs font-semibold text-nx-ink-2 mb-1">
              Notas u observaciones (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instrucciones especiales o referencia adicional"
              className="w-full px-3 py-2.5 bg-nx-surface-2 border border-nx-border-strong rounded-xl text-xs text-nx-ink focus:bg-nx-surface focus:outline-hidden focus:border-nx-ink min-h-[44px]"
            />
          </div>

          {/* Resumen final cuando aplica propina */}
          {canOfferTip && (
            <div className="p-3 bg-nx-surface-2 border border-nx-border-strong rounded-xl space-y-1 text-xs">
              <div className="flex items-center justify-between gap-2 text-nx-ink-2">
                <span>Total de la venta</span>
                <span className="font-bold text-nx-ink tabular-nums whitespace-nowrap">
                  {formatCurrency(total)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-nx-ink-2">
                <span>Propina (voluntaria)</span>
                <span className="font-bold text-amber-800 dark:text-amber-200 tabular-nums whitespace-nowrap">
                  {formatCurrency(tipPreviewNio)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-nx-border-strong text-sm font-black text-emerald-900 dark:text-emerald-200">
                <span>Total a cobrar</span>
                <span className="tabular-nums whitespace-nowrap">
                  {formatCurrency(totalWithTip)}
                </span>
              </div>
            </div>
          )}

          {/* Botón de confirmar cobro */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={
                isSubmitting ||
                isQuoteOfflineBlocked ||
                isTipCustomInvalid ||
                (activeTab === 'SIMPLE' && singleMethod === 'EFECTIVO' && isSingleShort) ||
                (activeTab === 'SIMPLE' && singleMethod === 'CREDITO' && !creditValidation.valid) ||
                (activeTab === 'MIXTO' && !mixedSummary.isCovered)
              }
              className="w-full py-4 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-nx-border-strong disabled:text-nx-ink-3 disabled:cursor-not-allowed text-white text-sm sm:text-base font-bold rounded-2xl transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-emerald-600/20 active:scale-98 min-h-[50px]"
            >
              {isSubmitting ? (
                <>
                  <CircleNotch size={18} className="animate-spin" />
                  <span>Cobrando...</span>
                </>
              ) : (
                <span className="tabular-nums whitespace-nowrap">
                  Confirmar y cobrar {formatCurrency(totalWithTip)}
                </span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Modal de Aprobación de Encargado */}
      <ManagerApprovalModal
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        actionTitle="Autorizar crédito excedido"
        actionDescription={`El monto solicitado (${formatCurrency(
          creditValidation.requested || total,
        )}) supera el límite de crédito disponible del cliente (${formatCurrency(
          creditValidation.available || 0,
        )}). Ingresá las credenciales del encargado para autorizar.`}
        actionCode="CREDIT_LIMIT_OVERRIDE"
        entityType="Customer"
        entityId={selectedCustomer.id || undefined}
        onApproved={(token) => {
          setApprovalToken(token);
          setLocalError(null);
        }}
      />
    </div>
  );
};
